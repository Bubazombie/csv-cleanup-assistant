import { checkFileSize } from "@/core/limits";
import { err, type Result } from "@/lib/result";

import { type OpenedFile } from "@/features/galley/opened-file";

import { type PrepareFile } from "./prepare-file";
import { type UploadError } from "./upload-error";

const CSV_NAME = /\.csv$/i;

/**
 * Checks the file's type and size before reading it, then parses it and runs the rules.
 * Every failure becomes an UploadError the start screen can explain.
 */
export async function openFile(
  file: File,
  prepare: PrepareFile,
): Promise<Result<OpenedFile, UploadError>> {
  const fileName = file.name;
  if (!CSV_NAME.test(fileName) && file.type !== "text/csv")
    return err({ kind: "not-csv", fileName });
  const size = checkFileSize(file.size);
  if (!size.ok)
    return err({
      kind: "too-large",
      fileName,
      bytes: file.size,
      limit: size.error.limit,
    });

  let text: string;
  try {
    text = await file.text();
  } catch {
    return err({ kind: "unreadable", fileName });
  }
  return prepare({ fileName, fileBytes: file.size, text });
}
