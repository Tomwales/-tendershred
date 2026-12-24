/**
 * Browser side of Paddle Billing: load Paddle.js and open the overlay checkout.
 *
 * The client token and price id arrive from the server (getCheckoutSession) and
 * are never hardcoded here. Paddle.js itself is fetched from Paddle's CDN on the
 * first click, so a visitor who never subscribes never loads it.
 */

const SCRIPT_SRC = "https://cdn.paddle.com/paddle/v2/paddle.js";

interface PaddleCheckoutEvent {
  name?: string;
  data?: unknown;
}

interface PaddleApi {
  Environment: { set(environment: "sandbox"): void };
  Initialize(options: {
    token: string;
    eventCallback?: (event: PaddleCheckoutEvent) => void;
  }): void;
  Checkout: { open(options: Record<string, unknown>): void };
}

declare global {
  interface Window {
    Paddle?: PaddleApi;
  }
}

let loading: Promise<PaddleApi> | null = null;

function loadPaddle(): Promise<PaddleApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Paddle checkout needs a browser."));
  }
  if (window.Paddle) return Promise.resolve(window.Paddle);

  loading ??= new Promise<PaddleApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    const script = existing ?? document.createElement("script");

    const onLoad = () => {
      if (window.Paddle) resolve(window.Paddle);
      else reject(new Error("Paddle.js loaded but did not expose an API."));
    };
    const onError = () => {
      loading = null;
      script.remove();
      reject(new Error("Paddle.js could not be loaded. Check the connection and try again."));
    };

    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });

    if (!existing) {
      script.src = SCRIPT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return loading;
}

export interface OpenCheckoutOptions {
  clientToken: string;
  priceId: string;
  /** Paddle.js environment: sandbox keeps test cards away from live money. */
  environment: "sandbox" | "production";
  /** Sent through as custom data so the webhook can match the payment to an account. */
  userId: string;
  email?: string | null;
  /** Called when Paddle reports the payment went through. */
  onCompleted?: () => void;
  /**
   * Called when the overlay closes for any reason, including the case where
   * `checkout.completed` never reaches the page, which is the only signal left.
   */
  onClosed?: () => void;
}

export async function openPaddleCheckout(options: OpenCheckoutOptions): Promise<void> {
  const paddle = await loadPaddle();

  // Environment must be set before Initialize; live is Paddle's default.
  if (options.environment === "sandbox") paddle.Environment.set("sandbox");

  // One handler, wired to both Initialize and Checkout.open: live tests have
  // shown the overlay closing without `checkout.completed` arriving, so the
  // caller is told about `checkout.closed` as well and decides what to do.
  const handleEvent = (event: PaddleCheckoutEvent): void => {
    if (event?.name === "checkout.completed") options.onCompleted?.();
    else if (event?.name === "checkout.closed") options.onClosed?.();
  };

  paddle.Initialize({ token: options.clientToken, eventCallback: handleEvent });

  const checkout: Record<string, unknown> = {
    items: [{ priceId: options.priceId, quantity: 1 }],
    customData: { userId: options.userId },
    settings: { displayMode: "overlay", theme: "dark", locale: "en" },
    eventCallback: handleEvent,
  };
  if (options.email) checkout.customer = { email: options.email };

  paddle.Checkout.open(checkout);
}
