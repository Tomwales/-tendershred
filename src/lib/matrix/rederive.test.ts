/**
 * Re-deriving a saved matrix from its own source text.
 *
 * The case that matters is the demo project: saved before the dealbreaker rules
 * existed, it shows DEALBREAKERS: 0 while today's parser finds four. Opening it
 * must re-derive the matrix, keep every row id and anything typed on a row, and
 * stamp the parser version so the work happens once and not on every open.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  matrixRowsFromParsed,
  PARSER_VERSION,
  rederiveMatrix,
  refreshProjectMatrix,
} from "~/lib/matrix/rederive";
import { parseTender } from "~/lib/parser";
import type { ParsedRequirement } from "~/lib/parser";
import { SAMPLE_TENDER } from "~/lib/sample-tender";
import { JsonStore } from "~/lib/store/json";
import type { StoredRequirement } from "~/lib/store/types";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

async function freshStore(): Promise<JsonStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-rederive-"));
  tempDirs.push(dir);
  const store = new JsonStore(path.join(dir, "store.json"));
  await store.init();
  return store;
}

const TODAY = parseTender(SAMPLE_TENDER).requirements;

/** The same rows as an older parser saved them: no dealbreaker rules at all. */
function staleRowsFrom(parsed: ParsedRequirement[]) {
  return matrixRowsFromParsed(parsed).map((row) => ({
    ...row,
    potentialDealbreaker: false,
    potentialDealbreakerReason: null,
    triggers: [],
  }));
}

function withIds(
  rows: ReturnType<typeof staleRowsFrom>,
  projectId = "p",
): StoredRequirement[] {
  return rows.map((row, index) => ({
    ...row,
    id: `row-${index + 1}`,
    projectId,
  })) as StoredRequirement[];
}

const INSURANCE_QUOTE = TODAY.find((row) => /indemnity insurance/i.test(row.quote))?.quote as string;

describe("rederiveMatrix", () => {
  test("the stale demo rows gain today's dealbreaker flags and keep their ids", () => {
    const stored = withIds(staleRowsFrom(TODAY));
    const rows = rederiveMatrix(stored, TODAY);

    const insurance = rows.find((row) => row.quote === INSURANCE_QUOTE);
    expect(insurance).toBeDefined();
    expect(insurance?.potentialDealbreaker).toBe(true);
    expect(typeof insurance?.potentialDealbreakerReason).toBe("string");
    expect((insurance?.potentialDealbreakerReason ?? "").length).toBeGreaterThan(0);
    expect(insurance?.id).toBe(stored.find((row) => row.quote === INSURANCE_QUOTE)?.id);
    expect(rows.filter((row) => row.potentialDealbreaker === true).length).toBe(
      TODAY.filter((row) => row.potentialDealbreaker).length,
    );
  });

  test("a PDF page the re-run cannot recompute is kept", () => {
    const stored = withIds(staleRowsFrom(TODAY)).map((row) => ({ ...row, page: 12 }));
    const rows = rederiveMatrix(stored, TODAY);
    expect(rows.every((row) => row.page === 12)).toBe(true);
  });

  test("anything the user typed on a row survives the re-derive", () => {
    const stored = withIds(staleRowsFrom(TODAY)).map((row) => ({
      ...row,
      answer: "Met — policy AX-1180 with Hiscox, expires 2027-03-01",
      notes: "Send the certificate with the bid",
      status: "In progress",
    })) as StoredRequirement[];

    const rows = rederiveMatrix(stored, TODAY) as Array<
      (typeof stored)[number] & Record<string, unknown>
    >;
    const insurance = rows.find((row) => row.quote === INSURANCE_QUOTE);

    expect(insurance?.answer).toBe("Met — policy AX-1180 with Hiscox, expires 2027-03-01");
    expect(insurance?.notes).toBe("Send the certificate with the bid");
    expect(insurance?.status).toBe("In progress");
    // The parser's own fields are still today's.
    expect(insurance?.potentialDealbreaker).toBe(true);
  });

  test("rows the parser no longer finds are dropped and new rows arrive without ids", () => {
    const ghost = {
      ...withIds(staleRowsFrom(TODAY.slice(0, 1)))[0],
      id: "row-ghost",
      quote: "A sentence today's parser does not treat as a requirement.",
    };

    const rows = rederiveMatrix([ghost], TODAY);
    expect(rows.some((row) => row.id === "row-ghost")).toBe(false);
    expect(rows).toHaveLength(TODAY.length);
    expect(rows.every((row) => row.id === undefined)).toBe(true);
  });

  test("is deterministic: the same text gives the same matrix", () => {
    const stored = withIds(staleRowsFrom(TODAY));
    expect(rederiveMatrix(stored, TODAY)).toEqual(rederiveMatrix(stored, TODAY));
    expect(matrixRowsFromParsed(TODAY)).toEqual(matrixRowsFromParsed(TODAY));
  });
});

describe("refreshProjectMatrix", () => {
  test("a project saved by an older parser is re-derived once, keeping row ids and typed answers", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "bid@example.com", passwordHash: "hash" });
    const project = await store.projects.create(user.id, {
      name: "Demo tender",
      sourceText: SAMPLE_TENDER,
    });
    expect(project.parserVersion).toBeNull();

    // Saved with the old parser: no dealbreaker flags, and a typed answer.
    const stale = await store.requirements.replaceForProject(
      project.id,
      staleRowsFrom(TODAY).map((row) => ({ ...row, answer: "Met" })) as never,
    );
    const staleIds = stale.map((row) => row.id);
    expect(stale.filter((row) => row.potentialDealbreaker === true)).toHaveLength(0);

    const refresh = await refreshProjectMatrix(store, project);
    expect(refresh.rederived).toBe(true);
    expect(refresh.project.parserVersion).toBe(PARSER_VERSION);

    const expectedDealbreakers = TODAY.filter((row) => row.potentialDealbreaker).length;
    expect(expectedDealbreakers).toBeGreaterThan(0);
    expect(refresh.requirements.filter((row) => row.potentialDealbreaker === true)).toHaveLength(
      expectedDealbreakers,
    );

    // Every row came back with its old id and its typed answer.
    expect(refresh.requirements.map((row) => row.id).sort()).toEqual([...staleIds].sort());
    expect(
      refresh.requirements.every(
        (row) => (row as StoredRequirement & { answer?: string }).answer === "Met",
      ),
    ).toBe(true);

    // The stamp is stored, so the next open is a plain read.
    expect((await store.projects.find(project.id, user.id))?.parserVersion).toBe(PARSER_VERSION);
  });

  test("a project already stamped with the current parser is not re-derived again", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "bid@example.com", passwordHash: "hash" });
    const project = await store.projects.create(user.id, {
      name: "Demo tender",
      sourceText: SAMPLE_TENDER,
    });
    await store.requirements.replaceForProject(project.id, staleRowsFrom(TODAY) as never);
    const stamped = await store.projects.setParserVersion(project.id, user.id, PARSER_VERSION);
    expect(stamped?.parserVersion).toBe(PARSER_VERSION);

    const refresh = await refreshProjectMatrix(store, stamped!);
    expect(refresh.rederived).toBe(false);
    expect(refresh.requirements).toEqual(await store.requirements.listByProject(project.id));
  });

  test("a matrix built by an older parser version is re-derived again", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "bid@example.com", passwordHash: "hash" });
    const project = await store.projects.create(user.id, {
      name: "Demo tender",
      sourceText: SAMPLE_TENDER,
    });
    const stale = await store.requirements.replaceForProject(
      project.id,
      staleRowsFrom(TODAY) as never,
    );
    const behind = await store.projects.setParserVersion(project.id, user.id, PARSER_VERSION - 1);

    const refresh = await refreshProjectMatrix(store, behind!);
    expect(refresh.rederived).toBe(true);
    expect(refresh.project.parserVersion).toBe(PARSER_VERSION);
    expect(refresh.requirements.map((row) => row.id).sort()).toEqual(
      stale.map((row) => row.id).sort(),
    );
  });

  test("a project with no source text keeps its rows rather than being emptied", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "bid@example.com", passwordHash: "hash" });
    const project = await store.projects.create(user.id, { name: "Empty" });
    const rows = await store.requirements.replaceForProject(project.id, staleRowsFrom(TODAY) as never);

    const refresh = await refreshProjectMatrix(store, project);
    expect(refresh.rederived).toBe(false);
    expect(refresh.requirements.map((row) => row.id)).toEqual(rows.map((row) => row.id));
    // No stamp, so a later open tries again.
    expect((await store.projects.find(project.id, user.id))?.parserVersion).toBeNull();
  });

  test("an empty project is stamped without inventing rows", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "bid@example.com", passwordHash: "hash" });
    const project = await store.projects.create(user.id, { name: "Empty" });

    const refresh = await refreshProjectMatrix(store, project);
    expect(refresh.requirements).toEqual([]);
    expect(refresh.project.parserVersion).toBe(PARSER_VERSION);
    expect((await store.projects.find(project.id, user.id))?.parserVersion).toBe(PARSER_VERSION);
  });
});
