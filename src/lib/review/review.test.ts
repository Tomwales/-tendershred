/**
 * Review corrections: persistence, isolation, and what they change downstream.
 *
 * The parser's rows are never edited: a correction is stored beside the row and
 * applied by a pure function, so the verbatim quote and source stay as parsed
 * while the matrix, coverage, fingerprints, exports and amendment diff follow
 * the reviewer.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { diffMatrices } from "~/lib/amendments/diff";
import { fingerprintMatrix } from "~/lib/fingerprint";
import { matrixRowsFromParsed } from "~/lib/matrix/rederive";
import { parseTender } from "~/lib/parser";
import {
  applyCorrections,
  applyCorrectionsToAmended,
  correctionLines,
  reviewCountsLine,
  toParsedRequirements,
} from "./apply";
import { applyReview, readReviewInput } from "./actions";
import type { ReviewInput } from "./actions";
import { correctionMarker, parserSaid } from "./ui";
import type { Correction, EffectiveRequirement } from "./types";
import { JsonStore } from "~/lib/store/json";
import { buildResponseOutline } from "~/lib/summary/outline";

const tempDirs: string[] = [];
afterEach(async () => {
  while (tempDirs.length > 0) await rm(tempDirs.pop() as string, { recursive: true, force: true });
});

async function freshStore(): Promise<JsonStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "tendershred-review-"));
  tempDirs.push(dir);
  const store = new JsonStore(path.join(dir, "store.json"));
  await store.init();
  return store;
}

const SOURCE = [
  "1. Insurance",
  "The Supplier must hold professional indemnity insurance of £5m.",
  "The Supplier must provide a method statement of no more than 500 words.",
  "The Supplier must hold ISO 27001 certification.",
].join("\n");

const PARSED = parseTender(SOURCE).requirements;

async function seeded() {
  const store = await freshStore();
  const user = await store.users.create({ email: "bid@example.com", passwordHash: "h" });
  const project = await store.projects.create(user.id, { name: "Depot refit", sourceText: SOURCE });
  const rows = await store.requirements.replaceForProject(project.id, matrixRowsFromParsed(PARSED));
  return { store, user, project, rows };
}

function review(projectId: string, input: Partial<ReviewInput> & { requirementId: string }): ReviewInput {
  return {
    projectId,
    action: "accept",
    note: null,
    category: null,
    obligation: null,
    requirementType: null,
    actor: null,
    responseType: null,
    potentialDealbreaker: null,
    addedRow: null,
    mergedFrom: [],
    ...input,
  } as ReviewInput;
}

describe("corrections persist beside the parsed rows", () => {
  test("a correction is stored, listed, replaced on re-issue and removed", async () => {
    const { store, project, rows } = await seeded();
    const target = rows[0];

    const accepted = await store.corrections.upsert(project.id, {
      projectId: project.id,
      requirementId: target.id,
      action: "accept",
      reviewStatus: "accepted",
      category: null,
      obligation: null,
      requirementType: null,
      actor: null,
      responseType: null,
      potentialDealbreaker: null,
      note: null,
      addedRow: null,
      mergedFrom: [],
    });
    expect((await store.corrections.listByProject(project.id)).map((c) => c.id)).toEqual([accepted.id]);

    // Re-issuing an action replaces that row's correction, keeping its id.
    const reclassified = await store.corrections.upsert(project.id, {
      projectId: project.id,
      requirementId: target.id,
      action: "reclassify",
      reviewStatus: "reclassified",
      category: "Commercial",
      obligation: null,
      requirementType: null,
      actor: null,
      responseType: null,
      potentialDealbreaker: null,
      note: "It is a commercial condition",
      addedRow: null,
      mergedFrom: [],
    });
    expect(reclassified.id).toBe(accepted.id);
    expect(await store.corrections.listByProject(project.id)).toHaveLength(1);
    expect(reclassified.category).toBe("Commercial");

    expect(await store.corrections.remove(project.id, target.id)).toBe(true);
    expect(await store.corrections.remove(project.id, target.id)).toBe(false);
    expect(await store.corrections.listByProject(project.id)).toEqual([]);
  });

  test("deleting a project deletes its corrections; another project's stay", async () => {
    const { store, user, project, rows } = await seeded();
    const other = await store.projects.create(user.id, { name: "Kept", sourceText: SOURCE });
    const otherRows = await store.requirements.replaceForProject(
      other.id,
      matrixRowsFromParsed(PARSED),
    );
    await applyReview(store, user.id, review(project.id, { requirementId: rows[0].id }));
    await applyReview(store, user.id, review(other.id, { requirementId: otherRows[0].id }));

    expect(await store.projects.remove(project.id, user.id)).toBe(true);
    expect(await store.corrections.listByProject(project.id)).toEqual([]);
    expect(await store.corrections.listByProject(other.id)).toHaveLength(1);
  });

  test("the parsed row keeps its verbatim quote and source after a correction", async () => {
    const { store, user, project, rows } = await seeded();
    const target = rows[0];
    await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: target.id,
        action: "reclassify",
        category: "Commercial",
        obligation: "Desirable",
      }),
    );

    const stored = await store.requirements.listByProject(project.id);
    const same = stored.find((row) => row.id === target.id) as EffectiveRequirement;
    expect(same.quote).toBe(target.quote);
    expect(same.line).toBe(target.line);
    expect(same.category).toBe(target.category); // the stored row is untouched

    const matrix = applyCorrections(stored, await store.corrections.listByProject(project.id));
    const effective = matrix.rows.find((row) => row.id === target.id) as EffectiveRequirement;
    expect(effective.quote).toBe(target.quote);
    expect(effective.category).toBe("Commercial");
    expect(effective.obligation).toBe("Desirable");
    expect(effective.original?.category).toBe(target.category);
    expect(effective.reviewStatus).toBe("reclassified");
  });
});

describe("what each action does to the effective matrix", () => {
  test("reject removes the row from the matrix and keeps it in the record", async () => {
    const { store, user, project, rows } = await seeded();
    await applyReview(store, user.id, review(project.id, { requirementId: rows[0].id, action: "reject" }));
    const corrections = await store.corrections.listByProject(project.id);
    const matrix = applyCorrections(await store.requirements.listByProject(project.id), corrections);

    expect(matrix.rows).toHaveLength(rows.length - 1);
    expect(matrix.excluded).toHaveLength(1);
    expect(matrix.excluded[0].quote).toBe(rows[0].quote);
    expect(matrix.excluded[0].reviewStatus).toBe("rejected");
    expect(matrix.counts.rejected).toBe(1);
    expect(matrix.counts.active).toBe(rows.length - 1);
    expect(matrix.counts.unreviewed).toBe(rows.length - 1);
  });

  test("split adds a child row quoting part of the parent, and the parent keeps its quote", async () => {
    const { store, user, project, rows } = await seeded();
    const parent = rows.find((row) => /500 words/.test(row.quote)) as (typeof rows)[number];
    const result = await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: parent.id,
        action: "split",
        addedRow: {
          quote: "no more than 500 words",
          category: null,
          obligation: null,
          requirementType: null,
          actor: null,
          responseType: null,
          wordLimit: 500,
          deadlineRaw: null,
          deadlineIso: null,
          potentialDealbreaker: null,
          potentialDealbreakerReason: null,
        },
      }),
    );
    expect(result.ok).toBe(true);

    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    const child = matrix.rows.find((row) => row.splitFrom === parent.id) as EffectiveRequirement;
    expect(child.ref).toBe(`${parent.ref}a`);
    expect(child.quote).toBe("no more than 500 words");
    expect(child.line).toBe(parent.line);
    expect(matrix.rows.find((row) => row.id === parent.id)?.quote).toBe(parent.quote);
  });

  test("a split quote that is not part of the row is refused", async () => {
    const { store, user, project, rows } = await seeded();
    const result = await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: rows[0].id,
        action: "split",
        addedRow: {
          quote: "The Supplier must hold ISO 27001 certification.",
          category: null,
          obligation: null,
          requirementType: null,
          actor: null,
          responseType: null,
          wordLimit: null,
          deadlineRaw: null,
          deadlineIso: null,
          potentialDealbreaker: null,
          potentialDealbreakerReason: null,
        },
      }),
    );
    expect(result.ok).toBe(false);
    expect(await store.corrections.listByProject(project.id)).toEqual([]);
  });

  test("merge absorbs the other rows and keeps their quotes in the record", async () => {
    const { store, user, project, rows } = await seeded();
    const [keep, absorbed] = rows;
    const result = await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: keep.id, action: "merge", mergedFrom: [absorbed.id] }),
    );
    expect(result.ok).toBe(true);

    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    expect(matrix.rows.some((row) => row.id === absorbed.id)).toBe(false);
    expect(matrix.rows.find((row) => row.id === keep.id)?.mergedFrom).toEqual([absorbed.id]);
    expect(matrix.excluded.find((row) => row.id === absorbed.id)?.quote).toBe(absorbed.quote);
    expect(matrix.counts.merged).toBe(1);

    const selfMerge = await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: keep.id, action: "merge", mergedFrom: [keep.id] }),
    );
    expect(selfMerge.ok).toBe(false);
  });

  test("add records a missed row quoted verbatim from the tender, numbered NEW-001", async () => {
    const { store, user, project } = await seeded();
    const quote = "The Supplier must hold ISO 27001 certification.";
    const result = await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: "",
        action: "add",
        addedRow: {
          quote,
          category: "Technical",
          obligation: "Mandatory",
          requirementType: "evidence response",
          actor: "supplier",
          responseType: "evidence",
          wordLimit: null,
          deadlineRaw: null,
          deadlineIso: null,
          potentialDealbreaker: null,
          potentialDealbreakerReason: null,
        },
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.correction?.requirementId.startsWith("add-")).toBe(true);

    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    const added = matrix.rows.find((row) => row.introducedBy === "add") as EffectiveRequirement;
    expect(added.ref).toBe("NEW-001");
    expect(added.quote).toBe(quote);
    expect(added.line).toBe(4);
    expect(added.section).toBe("1. Insurance");
    expect(matrix.counts.added).toBe(1);

    // A quote that is not in the tender text is refused.
    const invented = await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: "",
        action: "add",
        addedRow: {
          quote: "The supplier must provide a free unicorn.",
          category: "Technical",
          obligation: "Mandatory",
          requirementType: null,
          actor: null,
          responseType: null,
          wordLimit: null,
          deadlineRaw: null,
          deadlineIso: null,
          potentialDealbreaker: null,
          potentialDealbreakerReason: null,
        },
      }),
    );
    expect(invented.ok).toBe(false);
  });

  test("add accepts a heading with an em dash and a body sentence, storing the source's own wording", async () => {
    const store = await freshStore();
    const user = await store.users.create({ email: "bid@example.com", passwordHash: "h" });
    const source = [
      "Invitation to Tender — Digital Case Management Platform",
      "1. Insurance",
      "The Supplier must hold professional indemnity insurance of £5m.",
    ].join("\n");
    const project = await store.projects.create(user.id, { name: "Heading", sourceText: source });
    await store.requirements.replaceForProject(
      project.id,
      matrixRowsFromParsed(parseTender(source).requirements),
    );

    const heading = "Invitation to Tender — Digital Case Management Platform";
    const cases: Array<{ quote: string; stored: string; line: number }> = [
      { quote: heading, stored: heading, line: 1 },
      // Pasted with an ordinary hyphen: accepted, stored as the source spells it.
      { quote: "Invitation to Tender - Digital Case Management Platform", stored: heading, line: 1 },
      {
        quote: "The Supplier must hold professional indemnity insurance of £5m.",
        stored: "The Supplier must hold professional indemnity insurance of £5m.",
        line: 3,
      },
    ];

    for (const item of cases) {
      const result = await applyReview(
        store,
        user.id,
        review(project.id, {
          requirementId: "",
          action: "add",
          addedRow: {
            quote: item.quote,
            category: "Technical",
            obligation: "Mandatory",
            requirementType: null,
            actor: null,
            responseType: null,
            wordLimit: null,
            deadlineRaw: null,
            deadlineIso: null,
            potentialDealbreaker: null,
            potentialDealbreakerReason: null,
          },
        }),
      );
      expect(result.ok).toBe(true);
      expect(result.correction?.addedRow?.quote).toBe(item.stored);
      expect(result.correction?.addedRow?.line).toBe(item.line);
    }
  });

  test("edit actor and response type, and confirm or remove the risk flag", async () => {
    const { store, user, project, rows } = await seeded();
    const target = rows[0];
    await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: target.id,
        action: "edit",
        actor: "buyer",
        responseType: "none",
      }),
    );
    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: target.id, action: "risk", potentialDealbreaker: false }),
    );
    // Re-issuing on the same row replaces its correction, so use another row for the edit check.
    const second = rows[1];
    await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: second.id,
        action: "edit",
        actor: "buyer",
        responseType: "evidence",
      }),
    );

    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    const edited = matrix.rows.find((row) => row.id === second.id) as EffectiveRequirement;
    expect(edited.actor).toBe("buyer");
    expect(edited.responseType).toBe("evidence");
    expect(edited.original?.actor).toBe(rows[1].actor);
    expect(edited.reviewStatus).toBe("reclassified");

    // The risk flag can be removed, and the parser's reason goes with it.
    const flagged = await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: target.id, action: "risk", potentialDealbreaker: true }),
    );
    expect(flagged.ok).toBe(true);
    const after = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    ).rows.find((row) => row.id === target.id) as EffectiveRequirement;
    expect(after.potentialDealbreaker).toBe(true);
  });

  test("a risk flag leaves the review status alone, and removing it puts the row back", async () => {
    const { store, user, project, rows } = await seeded();
    const target = rows.find((row) => row.potentialDealbreaker !== true) as (typeof rows)[number];

    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: target.id, action: "risk", potentialDealbreaker: true }),
    );
    let matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    let row = matrix.rows.find((item) => item.id === target.id) as EffectiveRequirement;
    expect(row.reviewStatus).toBe("unreviewed");
    expect(row.potentialDealbreaker).toBe(true);
    expect(row.corrected).toBe(true);
    const reviewable = { key: row.id, ...row };
    expect(correctionMarker(reviewable)).toEqual({ kind: "changed", label: "Corrected" });
    expect(parserSaid(reviewable)).toBe("Parser originally said: not flagged");
    expect(matrix.counts.unreviewed).toBe(rows.length);
    expect(matrix.counts.accepted).toBe(0);

    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: target.id, action: "risk", potentialDealbreaker: false }),
    );
    matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    row = matrix.rows.find((item) => item.id === target.id) as EffectiveRequirement;
    expect(row.reviewStatus).toBe("unreviewed");
    expect(row.potentialDealbreaker).toBe(false);
    expect(row.corrected).toBe(false);
    expect(row.original).toBeNull();
    expect(correctionMarker({ key: row.id, ...row })).toBeNull();
    expect(parserSaid({ key: row.id, ...row })).toBeNull();
  });

  test("a risk flag keeps an accepted or reclassified row's status and field overrides", async () => {
    const { store, user, project, rows } = await seeded();
    const [accepted, reclassified] = rows;
    await applyReview(store, user.id, review(project.id, { requirementId: accepted.id, action: "accept" }));
    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: accepted.id, action: "risk", potentialDealbreaker: true }),
    );
    await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: reclassified.id,
        action: "reclassify",
        category: "Commercial",
        note: "commercial condition",
      }),
    );
    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: reclassified.id, action: "risk", potentialDealbreaker: true }),
    );

    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    const kept = matrix.rows.find((item) => item.id === accepted.id) as EffectiveRequirement;
    expect(kept.reviewStatus).toBe("accepted");
    expect(kept.potentialDealbreaker).toBe(true);
    const reclassed = matrix.rows.find((item) => item.id === reclassified.id) as EffectiveRequirement;
    expect(reclassed.reviewStatus).toBe("reclassified");
    expect(reclassed.category).toBe("Commercial");
    expect(reclassed.potentialDealbreaker).toBe(true);
    expect(reclassed.reviewNote).toBe("commercial condition");
  });

  test("a merge keeps the surviving row's review status", async () => {
    const { store, user, project, rows } = await seeded();
    const [keep, absorbed] = rows;
    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: keep.id, action: "merge", mergedFrom: [absorbed.id] }),
    );
    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    const survivor = matrix.rows.find((item) => item.id === keep.id) as EffectiveRequirement;
    expect(survivor.reviewStatus).toBe("unreviewed");
    expect(survivor.corrected).toBe(true);
    expect(matrix.rows.some((item) => item.id === absorbed.id)).toBe(false);
  });

  test("review completion counts add up", async () => {
    const { store, user, project, rows } = await seeded();
    await applyReview(store, user.id, review(project.id, { requirementId: rows[0].id, action: "accept" }));
    await applyReview(store, user.id, review(project.id, { requirementId: rows[1].id, action: "reject" }));

    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    expect(matrix.counts).toMatchObject({
      total: rows.length,
      active: rows.length - 1,
      accepted: 1,
      rejected: 1,
      unreviewed: rows.length - 2,
    });
    expect(reviewCountsLine(matrix.counts)).toContain("1 accepted");
    expect(reviewCountsLine(matrix.counts)).toContain("1 rejected");
  });
});

describe("corrections reach the fingerprint, exports and amendment diff", () => {
  test("the matrix fingerprint changes with a correction, the quote stays the same", async () => {
    const { store, user, project, rows } = await seeded();
    const before = fingerprintMatrix(rows);
    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: rows[0].id, action: "reclassify", category: "Commercial" }),
    );
    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    expect(matrix.rows[0].quote).toBe(rows[0].quote);
    expect(fingerprintMatrix(matrix.rows)).not.toBe(before);
  });

  test("the Markdown export lists the corrections and the rows they removed", async () => {
    const { store, user, project, rows } = await seeded();
    await applyReview(store, user.id, review(project.id, { requirementId: rows[0].id, action: "reject" }));
    await applyReview(
      store,
      user.id,
      review(project.id, {
        requirementId: rows[1].id,
        action: "reclassify",
        category: "Commercial",
        note: "Commercial condition",
      }),
    );
    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    const markdown = buildResponseOutline({
      projectName: project.name,
      sourceText: project.sourceText,
      requirements: matrix.rows,
      coverage: {},
      evidence: [],
      generatedAt: new Date("2026-12-28T09:00:00.000Z"),
      review: matrix,
    });
    expect(markdown).toContain("## Review corrections");
    expect(markdown).toContain("Category: Technical → Commercial");
    expect(markdown).toContain("Commercial condition");
    expect(markdown).toContain("Rows removed from the matrix by a reviewer");
    expect(markdown).toContain(rows[0].quote);
    expect(correctionLines(matrix).join("\n")).toContain("Rejected");
  });

  test("the amendment diff compares against the corrected matrix", async () => {
    const { store, user, project, rows } = await seeded();
    const target = rows.find((row) => /indemnity insurance/.test(row.quote)) as (typeof rows)[number];
    await applyReview(
      store,
      user.id,
      review(project.id, { requirementId: target.id, action: "reclassify", obligation: "Desirable" }),
    );
    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    // An amendment that changes nothing: against the raw parse the corrected
    // row would look like a change, against the reviewed matrix it does not.
    const amended = applyCorrectionsToAmended(parseTender(SOURCE).requirements, matrix);
    const diff = diffMatrices(toParsedRequirements(matrix.rows), amended);
    expect(diff.modified).toHaveLength(0);
    expect(diff.unchanged).toBe(rows.length);
  });

  test("a rejected row stays out of the amended matrix", async () => {
    const { store, user, project, rows } = await seeded();
    await applyReview(store, user.id, review(project.id, { requirementId: rows[0].id, action: "reject" }));
    const matrix = applyCorrections(
      await store.requirements.listByProject(project.id),
      await store.corrections.listByProject(project.id),
    );
    const amended = applyCorrectionsToAmended(parseTender(SOURCE).requirements, matrix);
    expect(amended.map((row) => row.quote)).not.toContain(rows[0].quote);
    const diff = diffMatrices(toParsedRequirements(matrix.rows), amended);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.modified).toHaveLength(0);
    expect(diff.unchanged).toBe(rows.length - 1);
  });
});

describe("isolation: another account cannot correct a project", () => {
  test("a review action through the wrong account writes nothing", async () => {
    const { store, project, rows } = await seeded();
    const bob = await store.users.create({ email: "bob@example.com", passwordHash: "h" });

    const result = await applyReview(store, bob.id, review(project.id, { requirementId: rows[0].id }));
    expect(result.ok).toBe(false);
    expect(result.error).toBe("Project not found.");
    expect(await store.corrections.listByProject(project.id)).toEqual([]);

    const unknownAction = await applyReview(
      store,
      bob.id,
      { ...review(project.id, { requirementId: rows[0].id }), action: null },
    );
    expect(unknownAction.ok).toBe(false);
  });

  test("corrections are scoped to their own project", async () => {
    const { store, user, project, rows } = await seeded();
    const other = await store.projects.create(user.id, { name: "Other", sourceText: SOURCE });
    await applyReview(store, user.id, review(project.id, { requirementId: rows[0].id }));

    expect(await store.corrections.listByProject(other.id)).toEqual([]);
    const otherMatrix = applyCorrections(await store.requirements.listByProject(other.id), []);
    expect(otherMatrix.rows).toEqual([]);
  });

  test("malformed input is dropped by the validator", () => {
    const input = readReviewInput({
      projectId: "p",
      requirementId: "r",
      action: "delete everything",
      category: "Made up",
      obligation: 42,
      mergedFrom: ["a", 7, null],
    });
    expect(input.action).toBeNull();
    expect(input.category).toBeNull();
    expect(input.obligation).toBeNull();
    expect(input.mergedFrom).toEqual(["a"]);
  });

  test("a correction for a row that is not in the project is refused", async () => {
    const { store, user, project } = await seeded();
    const result = await applyReview(store, user.id, review(project.id, { requirementId: "nope" }));
    expect(result.ok).toBe(false);
    expect(result.error).toBe("Requirement not found in this project.");
  });

  test("a stored correction is JSON-serialisable and round-trips", async () => {
    const { store, user, project, rows } = await seeded();
    await applyReview(store, user.id, review(project.id, { requirementId: rows[0].id, note: "Checked" }));
    const listed: Correction[] = await store.corrections.listByProject(project.id);
    expect(JSON.parse(JSON.stringify(listed))).toEqual(listed);
  });
});
