/**
 * Server-only file storage.
 *
 * One private bucket. The server holds the key; the browser only ever gets a
 * short-lived signed link. Never store a link, they expire. Store the key and
 * mint a fresh link when a page needs one.
 *
 * Storage is on when `STORAGE_BUCKET` is set. Without it every function here
 * throws, and callers treat uploads as unavailable.
 */

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** True when the bucket's secrets are present. */
export const isStorageSetUp = (): boolean =>
  Boolean(
    process.env.STORAGE_BUCKET &&
      process.env.STORAGE_ENDPOINT_URL &&
      process.env.STORAGE_ACCESS_KEY_ID &&
      process.env.STORAGE_SECRET_ACCESS_KEY,
  );

/** Path-style addressing is required by the bucket's endpoint. */
const s3 = () =>
  new S3Client({
    endpoint: process.env.STORAGE_ENDPOINT_URL,
    region: process.env.STORAGE_REGION,
    credentials: {
      accessKeyId: process.env.STORAGE_ACCESS_KEY_ID!,
      secretAccessKey: process.env.STORAGE_SECRET_ACCESS_KEY!,
    },
    forcePathStyle: true,
  });

const Bucket = () => process.env.STORAGE_BUCKET!;

/** A link the browser PUTs one file to, for 10 minutes. */
export const uploadUrl = (key: string, contentType: string) =>
  getSignedUrl(
    s3(),
    new PutObjectCommand({ Bucket: Bucket(), Key: key, ContentType: contentType }),
    { expiresIn: 600 },
  );

/** A link that shows or downloads a file, for five minutes. */
export const fileUrl = (key: string, fileName?: string) =>
  getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: Bucket(),
      Key: key,
      ...(fileName
        ? { ResponseContentDisposition: `inline; filename="${fileName.replace(/["\\]/g, "")}"` }
        : {}),
    }),
    { expiresIn: 300 },
  );

export const deleteFile = (key: string) =>
  s3().send(new DeleteObjectCommand({ Bucket: Bucket(), Key: key }));
