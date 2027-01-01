/**
 * The blog: every post in one place, so the index, the post pages, the sitemap,
 * llms.txt, RSS and the further reading blocks all read the same data.
 *
 * A post body is plain markdown using a small fixed subset: H2 headings,
 * paragraphs, unordered and ordered lists, a pipe table, fenced code and the
 * FAQ block (a bold question line followed by its answer). parseBlocks() turns
 * it into typed blocks and parseFaq() pulls the same FAQ the page shows, so the
 * FAQPage schema can never say something the reader cannot see. No markdown
 * library and no runtime dependency: deterministic, tested.
 */

export interface PostFaq {
  question: string;
  answer: string;
}

export interface Post {
  slug: string;
  title: string;
  description: string;
  /** ISO date, e.g. "2026-12-23". */
  date: string;
  /** ISO date of the last edit, when there has been one. */
  updated?: string;
  targetQuery: string;
  /** Featured image path under public/, e.g. "/images/blog/<slug>.png". */
  image: string;
  /** Alt text for the featured image, also used for og:image:alt. */
  imageAlt: string;
  /** Existing site pages this post is the cluster page for. */
  relatedPages: string[];
  /** Markdown body: no front matter, no H1 (the page renders the title as its H1). */
  body: string;
}

/* BODY_START */
const POST1_BODY = `
A tender compliance matrix is a table with one row per requirement in the tender: the requirement quoted word for word, where it came from (section, line and page), its category, whether it is mandatory or desirable, any word limit or deadline, and whether your company can meet it. It is the checklist your bid is scored against.

Last updated 23 December 2026. Karu tender figures updated 31 December 2026 to match the current parser.

## What goes in a tender compliance matrix?

Every column earns its place. A matrix that leaves one out sends the reader back to the PDF.

- **Reference.** The section or question number from the tender, so a colleague can find the row in the document.
- **The requirement, verbatim.** Quoted word for word, never paraphrased. The buyer scores your bid against its own wording.
- **Source.** The section heading, section number, line and, when the tender was a PDF, the page. TenderShred prints it as \`Page 12 · Sec 2.3 (Line 45)\`.
- **Category.** Technical, Commercial, Legal or Experience.
- **Mandatory or desirable.** The flag that decides pass or fail. A mandatory requirement is usually pass or fail and often has to be evidenced.
- **Word limit.** The limit the tender states for that answer, where it states one.
- **Deadline.** The closing date and any per-question deadline.
- **Dealbreaker.** Where the row's own quote contains a disqualifying condition: a certification or standard, an insurance or turnover minimum, or a hard submission deadline. The flag carries a named reason and the exact trigger phrase.
- **Owner and evidence.** Who on your team answers it, and the proof point or case study that backs the answer.
- **Status or verdict.** Where you stand on it, from covered to a gap.

## What does a real compliance matrix row look like?

The clearest way to see the shape is a real row from a real tender. TenderShred parsed a 93-page public advertisement tender for a lift sub-contract at Karatina University in Kenya (Tender No. KarU/OT/003/2021-2022), tendered under the open competitive method. The parser found **570 requirements**, of which **13 carry a dealbreaker flag**, **547 are mandatory and 23 desirable**, with an estimated writing effort of **1,500 words**.

One of those rows reads like this:

- **Reference:** REQ-010
- **Quote:** "Any tenderer found to have engaged in collusive conduct shall be disqualified and criminal and/or civil sanctions may be imposed."
- **Source:** Page 6 · Sec 2.0 (Line 72)
- **Category:** Legal
- **Obligation:** Mandatory
- **Word limit:** not stated
- **Dealbreaker:** Pass/fail wording: "shall be disqualified"

That last field is the one a hand-built spreadsheet usually leaves out. The requirement is not just a task to answer. It is a condition that can remove the bid, and the matrix names the reason and the phrase that triggered it.

The two SHA-256 fingerprints for that parse, printed on the example page so a buyer can re-upload the same PDF and compare:

\`\`\`
source sha-256
d78ceae337fbc119a4412cfd2d0bea4ddb803b226a1496bf040870020f900027
matrix sha-256
6a1967e38dd5397c58f924f0ded619ab3fb84243965f42da622d2f1ad34f1f40
\`\`\`

You can read the first 25 rows and both fingerprints on the [worked example page](/examples/karu-lift-tender).

## How do you build a tender compliance matrix by hand?

Start from the [free blank compliance matrix template](/resources/compliance-matrix-template). It carries the nine columns a working matrix needs: Ref, Requirement (verbatim), Category, Mandatory, Limit, Deadline, Owner, Evidence and Status. Copy them into a spreadsheet and you have the template. Then work through it in this order:

1. **Read the tender once, end to end, before typing.** Highlight every sentence that tells you what to do, supply, hold or prove.
2. **Give each requirement its own row, quoted word for word.** Put the section number, line and page beside it.
3. **Flag mandatory or desirable from the tender's own language.** "Shall", "must" and "is required to" are the usual mandatory markers. "Should", "desirable", "scored" and "encouraged" point to desirable.
4. **Copy across any word limit and deadline** the tender states for that answer. Write them down before you draft anything.
5. **Record a status against your own records.** Covered, partial or gap is enough to start. A gap on a mandatory row is a risk you want to see early.
6. **Name the evidence.** The proof point, case study or certificate that answers the row, and who owns the answer.

For a short tender of twenty pages, an hour or two is realistic. For a 93-page prose document with 570 requirements, it is a day's work before anyone writes a single answer, and that estimate is before the re-checking.

## Where does a spreadsheet stop?

A spreadsheet is a good place to keep a matrix once it exists. It is a poor tool for building one from a long, prose-heavy document. Three things it cannot do:

- **Show the quote trail.** A cell holds the quote you typed. It cannot take you back to line 72 of page 6 so you can check the wording against its context.
- **Re-derive itself when the tender is amended.** When an addendum lands, the old matrix does not update. Someone re-reads the document and patches rows by hand.
- **Print a fingerprint.** A spreadsheet cannot prove the matrix came from this text and not another version of it.

We compared the two approaches in more detail on the [compliance matrix in Excel vs TenderShred](/compare/excel) page.

## What are the five compliance verdicts?

TenderShred adds a compliance verdict to every row, checked against a company compliance profile of 28 fixed facts (insurances, certifications, policies, registrations, financials, references) entered once with a reference, an issue date and an expiry date.

| Verdict | What it means |
|---|---|
| Met | You recorded the fact, with a reference and a current expiry. |
| Expiring soon | The recorded fact expires before the tender's deadline. |
| Expired | The recorded expiry has passed. |
| Not met | The profile has no record of the fact, or records that you do not hold it. |
| Needs answer | The requirement is a question only a person can answer, not a fact on the profile. |

A "Met" means the account holder recorded that fact, with that reference and that expiry. No fact is ever inferred, and the product says plainly that it does not verify certificates with the issuer. The verdict is a record for you to check, not a guarantee a buyer will accept.

## How does TenderShred build one?

Paste the tender text or drop a PDF, DOCX or TXT on the [demo on the homepage](/) and press "Shred Tender". No account and no email address are needed. You get the filterable matrix straight away, with every requirement quoted verbatim, the section and line, the PDF page where there was one, a mandatory or desirable flag, word limits and deadlines, dealbreakers with their reasons, and an estimated writing effort.

The engine is deterministic code, with no LLM and no model. The same tender text always produces the same matrix, and the SHA-256 fingerprints of the source text and of the matrix are printed on the project view and in the export header, so you can check that claim rather than take it on trust. From there you can open any row in a split-screen pane and read the original text with the sentence highlighted, match rows against an evidence library for a coverage score, and export an Excel matrix, a Word skeleton or a Markdown outline.

When you want the matrix as a permanent record, a **$49** Single Tender Pack buys one tender shred with the exports, **$199 a month** is Solo with up to 5 active tenders, and **$499 a month** is the Bid Pro Workspace with up to 15 active tenders: the evidence library and coverage scoring, one person per account. The **Free** plan covers the live demo and the sample export. Prices are in USD and published on the [pricing page](/pricing).

## FAQ

**What is the difference between a compliance matrix and a requirements matrix?**
They are usually the same document. "Requirements matrix" describes what it holds, the list of requirements. "Compliance matrix" describes its job, checking each requirement against what your company can actually do. Some teams keep a third column set for evaluation weightings; that is a scoring matrix, which is a different tool.

**How long does it take to build a tender compliance matrix?**
By hand, an hour or two for a short tender, and most of a day for a long prose document. The 93-page Karu tender produced 570 requirements, which is a day of transcription before any answers are written. With a parser, the first pass is returned in under a minute and the time goes on checking the rows that matter.

**Is a compliance matrix the same as a bid response?**
No. The matrix is the checklist of what the buyer asked for and where you stand on it. The bid response is the written answer to each row, within the tender's word limits. The matrix comes first, and it tells you which rows the response has to cover.

**What is a dealbreaker in a tender?**
A requirement whose wording can disqualify a bid on its own: a certification or standard you must hold, an insurance or turnover minimum, or a hard submission deadline. The Karu tender carried 13 dealbreaker flags among its 570 requirements, each with a named reason and the exact phrase that triggered it.
`;
/* BODY_END */

const POST2_BODY = `
To read a tender document, pull out seven things before you draft: every requirement quoted word for word with its source, whether it is mandatory or desirable, any dealbreaker condition, word limits, deadlines, evaluation weightings and the questions deadline. Read once end to end, then build the list your bid will be scored against.

Last updated 23 December 2026. Karu tender figures updated 31 December 2026 to match the current parser.

## How do you read a tender document in the first hour?

Read the whole document once, end to end, without stopping to type. You are looking for the shape of it: what is being bought, who will score it, what you must submit and by when. One reading, one cup of coffee, no spreadsheet open.

Then read it a second time with the seven items below in front of you and mark every sentence that tells you what to do, supply, hold or prove. Those sentences are the requirements. Everything else is context.

Read the instructions to tenderers, the evaluation criteria and the submission requirements first, because they set the rules the rest of the document is read against. Do not skip the annexes, schedules or conditions of contract: that is where the numbers and the disqualifying clauses usually sit.

If the tender is a PDF, note the page as you go. Section number, line and page are what make a requirement findable again three weeks later, and they are what a colleague or a buyer will ask for.

## What are the seven things to extract from a tender?

1. **Every requirement, quoted word for word.** Never paraphrase. The buyer scores your bid against its own wording, so the sentence you copy is the sentence the answer has to satisfy. Put the section number, line and page beside it.
2. **Mandatory or desirable.** Take the flag from the tender's own language. "Shall", "must" and "is required to" are the usual mandatory markers. "Should", "desirable", "scored" and "encouraged" point to desirable.
3. **Any dealbreaker condition.** A certification or standard, an insurance or turnover minimum, or a hard submission deadline. These decide whether the bid can be read at all, and they are covered in their own section below.
4. **Word limits.** Where the tender states a limit for an answer, write it down exactly: 500 words, two pages, ten slides. It is a rule, not a suggestion.
5. **Deadlines.** The closing date and time, the time zone it is stated in, and any per-question or per-section deadline.
6. **Evaluation weightings.** Which questions are scored and how many marks or percent each carries. The weighting tells you where the writing time should go.
7. **The questions deadline.** The cut-off for clarification questions, which usually falls days before closing. Once it passes, an ambiguity you spotted becomes a risk you carry into the bid.

## Where do dealbreakers hide in tender prose?

Dealbreakers rarely appear in a neat table. They sit inside paragraphs, in the conditions of contract, or in a schedule halfway through the document, phrased as ordinary prose.

There are three kinds:

- **A certification or standard you must hold.** A named certificate, an accreditation, a licence or a standard, often with "valid" or "current" attached.
- **An insurance or turnover minimum.** "A minimum of" or "not less than" followed by a figure, and usually a date by which it must be in place.
- **A hard submission deadline.** A stated closing time, often with a warning that late bids will not be accepted.

The trigger phrases to scan for are plain: "must hold", "minimum of", "not less than", "evidence of", "shall be disqualified", "non-compliant bids will be rejected". A sentence that contains one of those is not just a task to answer. It is a condition that can remove the bid on its own.

The 93-page Karatina University lift tender made the point. TenderShred's parse found 570 requirements, of which 13 carried a dealbreaker flag, with 547 mandatory and 23 desirable. One of those rows, REQ-010, quotes "Any tenderer found to have engaged in collusive conduct shall be disqualified and criminal and/or civil sanctions may be imposed." Its source is Page 6, Sec 2.0, Line 72. Nothing in the word "requirement" flagged it. The pass/fail wording did.

Record the reason and the exact phrase for each one. A no-bid decision that names its reason can be explained to a colleague and checked by someone else.

## Why write down word limits and deadlines before drafting?

A word limit changes what an answer can say. At 500 words you have room for a position, one proof point and a close. At 1,500 you can tell a story. Finding out about the limit after you have written the answer means cutting it, or losing marks for ignoring it.

Word limits are also how you size the whole job. Tenders rarely state a total, so add the per-question limits up. For the open-ended mandatory rows with no stated limit, TenderShred estimates about 250 words each and labels the total as an estimate. For the Karu tender that came to an estimated 1,500 words of writing effort, which is a number worth knowing before you promise a colleague the bid will be finished by Friday.

Deadlines need the same care. Write the closing date and time, with its time zone, at the top of the page. Write the questions deadline next to it, because it arrives first. A question asked after the cut-off gets no answer, and the ambiguity stays in your bid.

## What is on a tender reading checklist?

Copy this list into the front of the tender and work down it.

- Read the whole document once before extracting anything.
- Start with the instructions to tenderers, the evaluation criteria and the submission requirements.
- Mark every sentence that tells you to do, supply, hold or prove something.
- Quote each one verbatim, with its section, line and page.
- Tag it mandatory or desirable from the tender's own wording.
- Flag every certification, insurance or turnover minimum and hard deadline as a dealbreaker, with its reason.
- Copy every word limit and deadline exactly as written.
- Note the weighting beside each scored question.
- List the documents you must submit, in what format and in what order.
- Put a status against each row from your own records: covered, partial or gap.
- Check the gap list against what your company actually holds before deciding to bid.

That last line is the one people rush. A gap on a mandatory row is a risk you want to see on day one, not the week the bid is due.

## What does a parser do that reading by hand does not?

TenderShred runs this same checklist as deterministic code, with no LLM and no model. Paste the tender text or drop a PDF, DOCX or TXT on the [demo on the homepage](/) and press "Shred Tender". No account and no email address are needed.

Every row comes back with the verbatim quote, a category, a mandatory or desirable flag, any word limit and deadline, and a dealbreaker flag with a named reason and the exact trigger phrase. The source prints as \`Page 12 · Sec 2.3 (Line 45)\`, and stated word limits show as pills such as \`STRICT: 500w\`. Click any row and the original text opens beside it, scrolled to that requirement with the sentence highlighted, so you can check the wording against its context.

The same tender text always produces the same matrix, and SHA-256 fingerprints of the source text and of the matrix are printed on the project view and in the export header, so you can check the claim rather than take it on trust. The companion post on [what a tender compliance matrix looks like](/blog/tender-compliance-matrix) shows what a finished row contains.

If you read tenders for clients rather than for one employer, see [TenderShred for bid consultancies](/solutions/bid-consultancies).

When you want the matrix as a permanent record, a **$49** Single Tender Pack buys one tender shred with the exports, **$199 a month** is Solo with up to 5 active tenders, and **$499 a month** is the Bid Pro Workspace with up to 15 active tenders: the evidence library and coverage scoring, one person per account. The **Free** plan covers the live demo and the sample export. Prices are in USD and published on the [pricing page](/pricing).

## FAQ

**How long does it take to read a tender?**
A short tender of twenty pages can be read and checked in an hour or two. A 93-page prose document is most of a day before anyone writes an answer, because the 570 requirements in the Karu tender each need a row. With a parser the first pass comes back in under a minute, and the time goes on checking the rows that matter.

**What is a desirable requirement?**
A requirement the buyer would like you to meet but does not use to pass or fail the bid. It is usually scored rather than checked, so a strong answer to a desirable requirement can win marks without being the difference between a compliant and a non-compliant bid. Treat it as worth answering well, not as optional to notice.

**What is a clarification question?**
A question you send the buyer before the questions deadline to settle something the tender leaves ambiguous: a missing word limit, an unclear scope, a deadline or a certificate that does not quite match. The buyer answers all questions in writing to every bidder, usually as an addendum, so the answer becomes part of the tender for everyone. Ask early, in writing, and only about the document, not about your own bid.
`;

const POST3_BODY = `
A bid or no-bid decision turns on three dealbreakers: a certification or standard you must hold, an insurance or turnover minimum, and a hard submission deadline. If the tender requires one and your company cannot meet it, no amount of good writing will save the bid. Find them first, record the reason, then decide.

Last updated 24 December 2026. Karu tender figures updated 31 December 2026 to match the current parser.

## What is a bid or no-bid decision?

A bid or no-bid decision is the call you make in the first hour, before anyone writes an answer: is this tender one we are allowed to win? It is a different question from "can we score well". Scoring is about the quality of your answers. Qualification is about conditions the buyer sets that a bid must satisfy to be read at all.

Most teams make this call on a feeling: the tender looks interesting, the deadline is three weeks away, the scope is close to last year's. The feeling may be right. It is also hard to defend when the bid is disqualified on page one, and hard to explain to a colleague who wants to know why you spent a week on a bid that was never going to be read.

The three conditions below are the ones that decide it. They disqualify a bid on their own, whatever else the bid says. They are what TenderShred calls dealbreakers, and each one is recorded with a named reason and the exact phrase that triggered it.

## What are the three kinds of tender dealbreaker?

**A certification or standard you must hold.** A named certificate, accreditation, licence or standard, usually with "valid" or "current" attached. It might be an ISO standard, a trade registration, a sector licence or a buyer-specific accreditation. Check whether your company holds it, whether it is in date, and whether the certificate names the right entity.

**An insurance or turnover minimum.** "A minimum of" or "not less than" followed by a figure, and usually a date by which it must be in place. Check the level you actually hold, the level you can obtain, and the date the tender requires it by. A policy that renews after the closing date does not meet a requirement that is live on the closing date.

**A hard submission deadline.** A stated closing date and time, often with a warning that late bids will not be accepted. Check the time zone it is written in, the channel it must arrive through, and whether there is a separate questions deadline that arrives first.

There is a fourth phrase pattern that behaves the same way: disqualifying wording. "Shall be disqualified", "will be rejected as non-responsive", "shall result in the disqualification of all Tenders". TenderShred flags these as dealbreakers too, with the reason "Pass/fail wording", because the sentence that carries the threat is the sentence that removes the bid. In the Karu tender below, most of the flags came from exactly this kind of wording.

## How do you check a tender for dealbreakers in ten minutes?

1. **Find the eligibility or preliminary examination section.** In public tenders it is usually titled "Eligibility", "Mandatory requirements", "Preliminary evaluation" or "Responsiveness". In enterprise RFPs it sits in the supplier requirements or the conditions of contract.
2. **Read the submission instructions and the closing date.** Write the date, the time, the time zone and the channel at the top of the page. Add the questions deadline beside it, because it comes first.
3. **Scan for the trigger phrases.** "Must hold", "minimum of", "not less than", "evidence of", "valid", "current", "shall be disqualified", "non-responsive", "must be received by", "will not be accepted". You are not reading for meaning yet, only marking the sentences that contain one of those.
4. **For each one, copy the requirement word for word and write the condition it sets.** The certificate, the figure, the date. Put the section, line and page beside it so someone else can check it.
5. **Check each condition against your own records.** For a certificate: do you hold it, what is the number, what is the expiry date? For insurance: what limit, what expiry? For turnover: what figure, for which financial year? For a deadline: can you physically deliver by then?
6. **Compare every expiry date with the closing date, not with today.** A certificate that is valid now but lapses before the deadline is a problem you want to see this week, not the week the bid is due.
7. **Mark each one of three ways:** met, can be met before the deadline, or cannot be met. The third is a no-bid, or a clarification question sent before the questions deadline.

The whole check takes ten minutes on a short tender and perhaps twenty on a long one, because you are only looking for the sentences that carry a condition. What takes time is reading the rest of the document, which is the work in [how to read a tender document](/blog/how-to-read-a-tender-document).

## What do dealbreakers look like in a real tender?

The clearest way to see the shape is the same worked example used for [what a tender compliance matrix looks like](/blog/tender-compliance-matrix). TenderShred parsed a 93-page public advertisement tender for a lift sub-contract at Karatina University in Kenya (Tender No. KarU/OT/003/2021-2022). The parser found **570 requirements**, of which **13 carry a dealbreaker flag**, with **547 mandatory and 23 desirable**, and an estimated writing effort of **1,500 words**.

Four of the thirteen, each quoted exactly as the tender wrote it:

- **REQ-010**, Page 6 · Sec 2.0 (Line 72): "Any tenderer found to have engaged in collusive conduct shall be disqualified and criminal and/or civil sanctions may be imposed." Dealbreaker reason: pass/fail wording, "shall be disqualified".
- **REQ-131**, Page 15 · Sec 22.0 (Line 238): "Tenders must be received by the Procuring Entity at the address specified in the TDS and no later than the date and time also specified in the TDS." Dealbreaker reason: hard submission deadline, "must be received by".
- **REQ-170**, Page 18 · Sec 31.0 (Line 292): "Any error detected if considered a major deviation that affects the substance of the tender, shall lead to disqualification of the tender as non-responsive." Dealbreaker reason: pass/fail wording, "disqualification".
- **REQ-255**, Page 27 · Sec 2.0 (Line 461): "Preliminary evaluation (Mandatory requirements) To be deemed as responsive, tenders shall be checked for the following mandatory requirements: Item Description Remark (×/√)". Dealbreaker reason: pass/fail wording, "Mandatory".

Three things stand out. None of the four sits in a neat "dealbreaker" table. Each is an ordinary sentence in the body of the document. Each carries its reason and its trigger phrase, so a bid manager can see in one glance whether the flag is real. And the flag is a prompt to check, not a verdict: another of the thirteen, REQ-058, is "Non-attendance at the pre-arranged site visit and the pre-tender meeting will not be a cause for disqualification of a Tenderer." That sentence says the opposite of a disqualifier, and it is flagged only because the word "disqualification" appears in it. The named reason is what lets you tell the two apart in seconds.

The 13 flags in the Karu tender came from pass/fail wording and hard deadlines. No certification or insurance minimum in that document triggered the rule table, which is worth saying plainly: the kinds of dealbreaker that appear depend on the tender. A council contract will lean on insurance and accreditations; a goods tender will lean on turnover and submission mechanics.

You can read the first 25 rows, both SHA-256 fingerprints and the full count on the [worked example page](/examples/karu-lift-tender).

## What should you record when you say no?

Record the same things you would record for a yes: the requirement quoted word for word, its source, the reason it is a dealbreaker, and why your company cannot meet it. A no-bid note that names its reason can be checked by someone else, defended to a partner, and revisited if the buyer issues an addendum that changes the condition.

A short no-bid record is enough:

- **The requirement**, verbatim, with its section, line and page.
- **The condition it sets**: the certificate, the figure, the date.
- **The gap**: what your company holds today and what is missing.
- **Whether it can be closed before the deadline**, and at what cost.
- **The decision and the date**, and who made it.

Write down what would have changed the answer. "We do not hold the accreditation and it takes nine months" is a different note from "we are not sure". The first tells you when to bid next year. The second tells you nothing. And if a certificate or an insurance level can be in place before closing, or a clarification question could settle whether a condition applies to you, the decision is a bid with a condition, and the condition has a date.

## How does TenderShred help with a bid or no-bid decision?

TenderShred flags every requirement whose own quote contains a disqualifying condition, with a named reason from the rule table and the exact trigger phrase. The matrix shows a dealbreaker count, a Dealbreakers-only filter, and the trigger words tinted in the quote without changing a single character of it. Click any flagged row and the original text opens beside it, scrolled to that requirement with the sentence highlighted, so you can read the sentence in context before you trust the flag.

The flags are grouped by kind on the Bid / No-Bid Gatekeeper card, so the three dealbreaker kinds sit side by side: a certification or standard, an insurance or turnover minimum, a hard submission deadline. That card is the ten-minute check, done from the parsed document rather than from a skim.

The engine is deterministic code, with no LLM and no model. The same tender text always produces the same matrix, and the SHA-256 fingerprints of the source text and of the matrix are printed on the project view and in the export header, so the record of why you said no can be checked later. Paste the tender text or drop a PDF, DOCX or TXT on the [demo on the homepage](/) and press "Shred Tender". No account and no email address are needed.

When you want the matrix as a permanent record, a **$49** Single Tender Pack buys one tender shred with the exports, **$199 a month** is Solo with up to 5 active tenders, and **$499 a month** is the Bid Pro Workspace with up to 15 active tenders: the evidence library and coverage scoring, one person per account. The **Free** plan covers the live demo and the sample export. Prices are in USD and published on the [pricing page](/pricing).

If you run bid or no-bid checks for clients rather than for one employer, see [TenderShred for bid consultancies](/solutions/bid-consultancies).

## FAQ

**What is a dealbreaker in a tender?**
A requirement whose wording can disqualify a bid on its own: a certification or standard you must hold, an insurance or turnover minimum, or a hard submission deadline. TenderShred also flags pass/fail wording such as "shall be disqualified". Each flag carries a named reason and the exact phrase that triggered it. The Karu tender carried 13 dealbreaker flags among its 570 requirements.

**Can a desirable requirement be a dealbreaker?**
Usually not. A desirable requirement is scored rather than used to pass or fail a bid, so missing one costs marks rather than the bid itself. The exception is a desirable-looking sentence that carries disqualifying wording; the phrase decides, not the label. Check the wording, and if the tender is unclear, ask before the questions deadline.

**Should you bid on a tender you cannot fully meet?**
Not if the gap is on a mandatory dealbreaker and cannot be closed before the closing date. A bid that fails a pass/fail condition is not read further, whatever its quality. If the gap is on a scored requirement, a bid can still win on the strength of the rest; price it and resource it with the gap in view. If a clarification question could settle whether the condition applies to you, ask it before the questions deadline and decide on the answer.

**Is a dealbreaker the same as a mandatory requirement?**
No. In practice a dealbreaker is almost always a mandatory requirement, but most mandatory requirements are not dealbreakers. A mandatory requirement is something you must answer or supply; a dealbreaker is a condition that can remove the bid on its own if you cannot meet it. The Karu tender had 547 mandatory requirements and 13 dealbreakers among them.
`;

const POST4_BODY = `
A mandatory requirement is a condition a bid must meet to be evaluated, usually pass or fail and often evidenced. A desirable requirement is scored rather than used to fail a bid. List the two separately, quote each word for word, and check each mandatory one against a record of what your company actually holds.

Last updated 24 December 2026. Karu tender figures updated 31 December 2026 to match the current parser.

## What is the difference between a mandatory and a desirable requirement?

A mandatory requirement is a condition a bid must meet to be evaluated at all. In most public tenders it is pass or fail: the buyer checks it at a preliminary stage, and a bid that fails one is set aside before the rest is read. It is often something you have to evidence rather than claim: a certificate, an insurance level, a registration number, an audited account, a named referee.

A desirable requirement is a quality the buyer would like to see and scores rather than uses to fail a bid. An additional accreditation, extra experience, a stronger policy or a wider set of case studies. Missing a desirable requirement costs marks. Missing a mandatory one can end the bid.

Both are requirements, and the difference is what the buyer does with the answer. The label is not always written in the sentence: a buyer may mix both in one list, or write a pass/fail condition in prose that never uses the word "mandatory". The wording decides, so quote it and read it.

That matters most where preliminary checks are strict. Health tenders commonly ask for named certifications and insurance levels up front; construction and facilities tenders lean on accreditations, health and safety records and turnover minimums. See [TenderShred for public-sector health](/solutions/public-sector-health) and [TenderShred for construction and facilities](/solutions/construction-and-facilities).

## Mandatory, desirable and scored: a short table

| | Mandatory | Desirable | Scored |
|---|---|---|---|
| What it is | A condition a bid must meet to be evaluated | A quality the buyer would like to see | A question the buyer marks against a weighting |
| What happens if you miss it | The bid can be set aside as non-responsive | You lose marks | You lose marks |
| How it is worded | "shall", "must", "is required to", "mandatory" | "should", "desirable", "encouraged", "an advantage" | "scored", "evaluated", "weighted", a percentage or a mark |
| What you need | Evidence, or a recorded fact with a reference | An answer, with the proof point if you have one | A written answer within any word limit |
| Where it is answered | Preliminary examination or compliance check | Evaluation | Evaluation |

Two things the table cannot show. A requirement can be both mandatory and scored: a question you must answer that also carries marks. And "desirable" is not a synonym for "scored", though desirable items are usually scored. A requirement is scored when the buyer gives it a weighting, and desirable when the buyer says it is not essential.

## How do you list mandatory and desirable requirements separately?

1. **Read for requirements, not for headings.** Every sentence that tells you what to do, supply, hold or prove gets its own row, quoted word for word, with its section, line and page.
2. **Read the wording.** "Shall", "must", "is required to" and "mandatory" usually mark a mandatory requirement. "Should", "desirable", "encouraged" and "would be an advantage" point to desirable. "Scored", "evaluated", "weighted" and "marks" point to a scored question.
3. **Put the mandatory rows on a list of their own, first.** They decide whether the rest of the bid is read, so they are the list to check against your records before anyone writes.
4. **Against each mandatory row, write where you stand and the proof.** The certificate number, the insurance limit, the turnover figure for the right financial year.

The scale is why this needs to be a list and not a read-through. The 93-page university lift tender used in [what a tender compliance matrix is](/blog/tender-compliance-matrix) produced **570 requirements**: **547 mandatory and 23 desirable**, with **13 dealbreaker flags** among them and an estimated writing effort of **1,500 words**. The same habit is set out in [how to read a tender document](/blog/how-to-read-a-tender-document).

## The evidence problem: "Met" only means you recorded the fact

A mandatory requirement usually asks you to evidence something, and this is where a matrix earns its place. It is not enough to write "yes" beside the row. The buyer wants the certificate, the policy schedule or the reference, and the account of your company behind it has to be accurate.

TenderShred turns a company's records into a compliance profile: 28 fixed facts entered once, each with a value, a reference, an issue date and an expiry date, or a tick for "does not expire", and a held or not held state. Every requirement then carries a verdict checked against that profile.

The verdict is only as good as the record behind it, and the product is plain about that. A **Met** means the account holder recorded that fact, with that reference and that expiry. No fact is inferred. TenderShred does not verify certificates with the issuer, and it cannot; the verdict is a record for you to check, not a guarantee a buyer will accept. So enter the reference number and expiry when you record the fact, and attach the certificate document (PDF, JPG or PNG up to 10 MB) so the proof sits beside the claim. Evidence attached shows on the matrix row and on the profile.

## What are the five compliance verdicts?

| Verdict | What it tells you |
|---|---|
| Met | The profile records the fact as held, with a reference and an expiry that has not passed. Where the quote states a minimum amount, the recorded value meets it. |
| Expiring soon | The recorded expiry falls within the next 60 days. |
| Expired | The recorded expiry has passed. |
| Not met | You marked the fact as not held, or the amount you recorded is below the minimum the quote asks for. |
| Needs answer | The profile has no record for the fact, or the requirement is not a fact the profile covers, so a person has to answer it. |

Each verdict carries a sentence explaining it: "Your profile records Public liability insurance (PL-2026-0417), valid until 2027-03-31", or "You marked ISO 27001 as not held in your profile." That sentence is the bit a colleague can check.

On the matrix, the verdict sits in a Compliance column beside the mandatory or desirable flag. The executive summary carries a verdict strip, the Excel and Word exports carry a compliance appendix, and the dashboard lists facts that are expiring. The window is short on purpose: a certificate that lapses inside 60 days is a renewal to start now. And the date to compare an expiry with is the closing date, not today.

## What are the 28 facts worth recording once?

The profile is a fixed list of 28 facts, in six groups:

- **Insurance (4):** professional indemnity, public liability, employers' liability, cyber liability.
- **Certifications (5):** ISO 27001, ISO 9001, ISO 14001, Cyber Essentials, SOC 2.
- **Policies (9):** data protection / GDPR, information security, health and safety, environmental, anti-bribery, equality and diversity, modern slavery statement, business continuity plan, safeguarding.
- **Registrations (4):** company registration, VAT registration, DUNS number, ICO registration.
- **Financial (3):** annual turnover, years trading, audited accounts.
- **References (3):** client references, case studies, public sector experience.

The list is fixed rather than free-form for a reason: a verdict is only possible when a requirement's wording can be matched to a named fact. It covers what tenders most often ask to see. A requirement outside the list is not lost; it gets **Needs answer**, which is the honest verdict for something only a person can answer.

Marking a fact as not held is worth doing too. An unrecorded fact reads Needs answer, which looks like an open question. A fact recorded as not held reads Not met, which is a gap you can plan around or decline on. That is the same reasoning behind the dealbreakers in [bid or no-bid](/blog/bid-no-bid-dealbreakers).

## How does TenderShred handle mandatory and desirable requirements?

Paste the tender text or drop a PDF, DOCX or TXT on the [demo on the homepage](/) and press "Shred Tender". No account and no email address are needed. Every requirement comes back quoted word for word with its section, line and PDF page, a mandatory or desirable flag read from the tender's own language, any word limit and deadline, and a dealbreaker flag with its named reason where the quote carries a disqualifying condition. The engine is deterministic code, with no LLM and no model: the same tender text always produces the same matrix, and the SHA-256 fingerprints of the source text and of the matrix are printed on the project view and in the export header.

Once you have a compliance profile, every row gains its verdict. From there you can open any row in a split-screen pane and read the original text with the sentence highlighted, match rows against an evidence library for a coverage score, and export an Excel matrix, a Word skeleton or a Markdown outline.

When you want the matrix as a permanent record, a **$49** Single Tender Pack buys one tender shred with the exports, **$199 a month** is Solo with up to 5 active tenders, and **$499 a month** is the Bid Pro Workspace with up to 15 active tenders: the evidence library and coverage scoring, the executive summary and all exports. The **Free** plan covers the live demo and the sample export. Prices are in USD, published on the [pricing page](/pricing), and each account is a single-user workspace: one seat, with no shared multi-user seats.

None of this is legal advice, and it is not a substitute for reading the tender. Requirements and their consequences vary by buyer; where the wording is unclear, ask the buyer before the questions deadline.

## FAQ

**What happens if you miss a mandatory requirement?**
In most public tenders a bid that fails a mandatory requirement is set aside as non-responsive at the preliminary examination, and its scored answers are never read. The tender's own wording sets the consequence, and some buyers allow a clarification or a correction of a minor error. Check the wording, and ask before the questions deadline rather than assume.

**What is a compliance verdict?**
A compliance verdict is the one-word answer a matrix row carries after its quote is checked against your company compliance profile: Met, Expiring soon, Expired, Not met or Needs answer. It records where you stand on that requirement. Met means the account holder recorded the fact, with a reference and an expiry; it does not mean TenderShred verified the certificate with the issuer.

**Do certificates expire?**
Most do. Certifications, insurance policies and registrations carry an expiry or renewal date, and a tender usually asks for the certificate to be valid at the closing date. Record the expiry beside the fact and compare it with the closing date, not with today. A certificate that lapses before the deadline is a gap you want to see weeks early.
`;

const POST5_BODY = `
Loopio's pricing page publishes no price. Read on 28 December 2026, it lists three tiers, Foundations, Enhanced and Enterprise, with "Let's Talk" on Foundations and "Request Pricing" on the other two, and ends in a custom quote. The page's FAQ says the Foundations tier includes 10 seats. Here is what the page does say, what to ask before you get on a call, and what a one-person bid manager can buy today.

Last updated 28 December 2026.

## What does Loopio's pricing page say?

The page (loopio.com/pricing, read 28 December 2026) opens with the line "Unlimited projects. Unmatched AI. Endless Possibilities." and then three plan cards. Each card carries a short description, a call to action, and a list of what the plan includes.

| Tier | Who the page says it is for | Price shown | What the card lists |
|---|---|---|---|
| Foundations | "For smaller or sales-led proposal teams." | Let's Talk | Unlimited Projects, Unlimited Library Entries, Generative AI, 10 customizable themes, Standard customer support |
| Enhanced | "For centralized, collaborative teams." Tagged "Most Popular". | Request Pricing | Everything in Foundations, plus Multi-Language Library, Confidential projects, Multi-step reviews, 15 customizable themes, Standard customer support |
| Enterprise | "For global companies with multiple teams." | Request Pricing | Everything in Enhanced, plus Separate business units, Unique sandboxes, Custom number of seats, 20 customizable themes, Premium customer support |

Below the three cards the page lists "Add-On Options": Project Translations ("Translate and answer RFPs in more than a dozen languages"), Onboarding Packages ("Support that sets your whole team up for success") and Industry Integrations ("Connect to your existing tools, including Copilot, ChatGPT, and more"). No add-on carries a price.

A support section follows, promising training and setup from an Onboarding Manager, ongoing guidance from Customer Success, an on-demand learning hub, and customer support by phone, email and in-app. The page then invites you to "Get Started with a Custom Quote": "Our team is happy to book a call to build a custom quote, tailored to your specific requirements." There is a "Request Pricing" form with fields for work email and job title, and the FAQ invites you to "book 15 minutes with our sales team".

The FAQ adds three facts that are not on the cards. On cost: "We offer flexible pricing options, starting with our Foundations tier, which includes 10 seats and is suitable for smaller, sales-led RFP teams. For more mature, collaborative proposal teams, we recommend the Enhanced or Enterprise package." On user levels: permissions can be set to one of four levels when collaborating on projects, "No Access, Participant, Creator, or Full Access". And on comparison, it points to a Loopio vs Responsive page and a guide to choosing RFP software.

## What does the page not say?

The page states no price, in any currency, for any tier. It states no contract length, no billing period, no per-seat rate and no add-on price. It does not say whether Foundations can be bought with fewer than 10 seats, or what happens to the seat count beyond them; only Enterprise lists "Custom number of seats". It names no certification or security standard on the pricing page itself, though a Security & Compliance page sits in the site navigation. It also does not say what migrating an existing answer library involves.

None of that means Loopio is expensive or cheap. It means the page is a sales enquiry, not a price list, and the figure you plan against only arrives after a call. That is the honest answer to "how much does Loopio cost": as of 28 December 2026, Loopio does not publish it.

## What should you ask Loopio before a quote?

Go to the call with the questions that move the number, and write the answers down:

1. **Seats.** How many seats does the quote include, and what does each additional seat cost? Foundations "includes 10 seats"; ask what a team of two or three pays, and whether a smaller seat count is possible.
2. **Library migration.** Does the quote include moving your existing answers, case studies and boilerplate into Loopio's library, and is migration priced separately? Ask what format they need and how long it takes.
3. **Add-ons.** Project Translations, Onboarding Packages and Industry Integrations are listed as add-ons with no price on the page. Ask which ones are in the quote, which are optional, and what each costs.
4. **Contract length and billing.** The page states no term. Ask for the minimum term, the billing period, the payment schedule, the renewal date, the notice period to leave, and whether the price is fixed or rises on renewal.
5. **Support level.** Standard support on Foundations and Enhanced, Premium on Enterprise. Ask what the difference is in response times and channels, and whether onboarding is included or an add-on.
6. **What happens to your content if you leave.** Ask how you export the library and projects, and in what format.

Two more are worth asking because the page does not answer them: what the product does with a tender beyond answering questions (does it extract requirements and score compliance?), and whether the price includes the generative AI features listed on every card. If the answers are vague, ask for them in writing before you sign.

## When is a team the right answer?

Be honest about this: if you are buying for a team, Loopio's page is describing the right kind of tool. Unlimited library entries, multi-step reviews, confidential projects, a multi-language library, separate business units for Enterprise, and four permission levels from No Access to Full Access. Those are features for a group of people maintaining a shared bank of approved answers and sending drafts through review. The page's own framing says as much: Foundations is "for smaller, sales-led proposal teams", Enhanced "for centralized, collaborative teams", Enterprise "for global companies with multiple teams".

If that is your situation, a shared library with reviews and roles is the thing you are buying, and a tool built around a single user will not replace it. TenderShred is not that tool. It is a single-user workspace, it does not write your response, and it has no shared multi-user library. The comparison of the two, field by field, is on the [TenderShred and Loopio comparison page](/compare/loopio), and the wider set of comparisons is on the [compare hub](/compare).

## What can a one-person bid manager buy today?

If you are one bid manager who rebuilds a compliance matrix in a spreadsheet every time an RFP lands, you do not have to wait for a quote. TenderShred publishes its prices on the [pricing page](/pricing), in USD:

- **Free.** The live demo and the sample export, with no account needed. Saved projects and full exports need a paid plan.
- **Single Tender Pack, $49 one-time.** One tender credit: one shred, the matrix, coverage scoring and gap list, and the outline export. No recurring charge.
- **Solo, $199 a month.** Up to 5 active tenders, the evidence library and coverage scoring, the executive summary and all exports.
- **Bid Pro Workspace, $499 a month.** Up to 15 active tenders, the evidence library and coverage scoring, the executive summary and all exports.

TenderShred is a different job from Loopio's. Paste a tender or drop a PDF, DOCX or TXT on the [demo on the homepage](/) and press "Shred Tender": you get every requirement quoted word for word with its section, line and PDF page, a mandatory or desirable flag, any word limit and deadline, and a dealbreaker flag with a named reason. Add a company compliance profile of 28 fixed facts and every row gains a verdict: Met, Expiring soon, Expired, Not met or Needs answer. A "Met" means the account holder recorded that fact, with that reference and that expiry; TenderShred does not verify certificates with the issuer.

Everything is deterministic code, with no LLM and no model: the same tender text always produces the same matrix, and the SHA-256 fingerprints of the source text and of the matrix are printed on the project view and in the export header. Exports are an Excel matrix, a Word skeleton and a Markdown outline. Each account is a single-user workspace, one seat, and all four plans are sold in USD through Paddle as merchant of record.

So the choice is not "which is cheaper" but "what are you buying". A team buying a shared answer library and a review workflow is looking at Loopio, and should get its quote. A single bid manager buying a fast, repeatable read of a tender, with a compliance matrix and a gap list, can start today at a published price.

Loopio details read from loopio.com/pricing on 28 December 2026. Prices change; check Loopio's page before you buy.

## FAQ

**Does Loopio publish pricing?**
No. As of 28 December 2026, loopio.com/pricing shows three tiers, Foundations, Enhanced and Enterprise, with "Let's Talk" on Foundations and "Request Pricing" on Enhanced and Enterprise. The page states no price, no currency and no contract length; it invites you to book a call or request pricing to build a custom quote.

**What is Loopio's cheapest tier?**
The page names Foundations as the starting point: "starting with our Foundations tier, which includes 10 seats and is suitable for smaller, sales-led RFP teams". It does not publish a price for Foundations. The card lists Unlimited Projects, Unlimited Library Entries, Generative AI, 10 customizable themes and Standard customer support.

**Is there an RFP tool with a published price?**
Yes. TenderShred publishes all four plans on its pricing page, in USD: Free covers the live demo and the sample export; $49 one-time for a Single Tender Pack (one tender credit, with the matrix, coverage and gap list and outline export); $199 a month for Solo (up to 5 active tenders); and $499 a month for the Bid Pro Workspace (up to 15 active tenders, evidence library, coverage scoring, executive summary and all exports). Each account is a single-user workspace. The demo on the homepage needs no account.
`;

export const POSTS: Post[] = [
  {
    slug: "tender-compliance-matrix",
    title: "What is a tender compliance matrix? (with a free template)",
    description:
      "A tender compliance matrix is a table with one row per requirement, the requirement quoted word for word, where it came from, whether it is mandatory, and whether you can meet it. Free blank template and a worked row from a real 93-page tender.",
    date: "2026-12-23",
    targetQuery: "tender compliance matrix",
    image: "/images/blog/tender-compliance-matrix.png",
    imageAlt:
      "Illustration of a tender document above a four-row compliance matrix, with a red flag on row 02",
    relatedPages: [
      "/resources/compliance-matrix-template",
      "/compare/excel",
      "/examples/karu-lift-tender",
      "/",
      "/pricing",
    ],
    body: POST1_BODY,
  },
  {
    slug: "how-to-read-a-tender-document",
    title: "How to read a tender document: what to extract before you write a word",
    description:
      "How to read a tender document in the first hour: the seven things to extract before you write, where dealbreakers hide in prose, and a checklist you can copy. Includes word limits, deadlines, weightings and the questions deadline.",
    date: "2026-12-23",
    targetQuery: "how to read a tender document",
    image: "/images/blog/how-to-read-a-tender-document.png",
    imageAlt:
      "Illustration of a tender page with one sentence highlighted in red and marked p. 3",
    relatedPages: [
      "/solutions/bid-consultancies",
      "/blog/tender-compliance-matrix",
      "/",
      "/pricing",
    ],
    body: POST2_BODY,
  },
  {
    slug: "bid-no-bid-dealbreakers",
    title: "Bid or no-bid: the three dealbreakers that decide whether to bid",
    description:
      "A bid is lost before writing starts when a certification, an insurance or turnover minimum, or a hard deadline cannot be met. The three kinds of tender dealbreaker, how to check them in ten minutes, and what to record when you say no.",
    date: "2026-12-24",
    targetQuery: "bid no bid decision",
    image: "/images/blog/bid-no-bid-dealbreakers.png",
    imageAlt:
      "Illustration of three numbered requirement rows, each marked with a red dealbreaker flag",
    relatedPages: [
      "/solutions/bid-consultancies",
      "/blog/tender-compliance-matrix",
      "/blog/how-to-read-a-tender-document",
      "/examples/karu-lift-tender",
      "/",
      "/pricing",
    ],
    body: POST3_BODY,
  },
  {
    slug: "mandatory-vs-desirable-requirements",
    title: "Mandatory vs desirable tender requirements: what they mean and how to answer them",
    description:
      "A mandatory requirement is pass or fail and usually evidenced; a desirable one is scored. How to tell them apart in the wording, list them separately, and turn each into a verdict from a compliance profile of 28 facts.",
    date: "2026-12-24",
    targetQuery: "mandatory vs desirable requirements",
    image: "/images/blog/mandatory-vs-desirable-requirements.png",
    imageAlt:
      "Illustration of a requirements table split into three red-flagged mandatory rows above three grey desirable rows",
    relatedPages: [
      "/solutions/public-sector-health",
      "/solutions/construction-and-facilities",
      "/blog/tender-compliance-matrix",
      "/blog/how-to-read-a-tender-document",
      "/blog/bid-no-bid-dealbreakers",
      "/",
      "/pricing",
    ],
    body: POST4_BODY,
  },
  {
    slug: "loopio-pricing",
    title: "Loopio pricing: what its pricing page says (and does not)",
    description:
      "Loopio's pricing page publishes no price: Foundations is \"Let's Talk\", Enhanced and Enterprise are \"Request Pricing\". What the page says as of 28 December 2026, what to ask before a quote, and TenderShred's published prices.",
    date: "2026-12-28",
    targetQuery: "Loopio pricing",
    image: "/images/blog/loopio-pricing.png",
    imageAlt:
      "Illustration of three pricing tier cards, each with an empty red-outlined price slot and grey placeholder bars",
    relatedPages: [
      "/compare/loopio",
      "/pricing",
      "/",
      "/compare",
    ],
    body: POST5_BODY,
  },
]

/** Canonical path of a post, e.g. "/blog/tender-compliance-matrix". */
export function postPath(post: Post): string {
  return `/blog/${post.slug}`;
}

/** Every post, newest first. */
export function allPosts(): Post[] {
  return [...POSTS].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.slug.localeCompare(b.slug);
  });
}

export function postBySlug(slug: string): Post | undefined {
  return POSTS.find((post) => post.slug === slug);
}

/**
 * Which posts each existing page points readers to (blog strategy 4.4). Slugs
 * that are planned but not published yet stay in the map, filtered out by
 * furtherReading() until the post lands in POSTS, so the block lights up the
 * day the post is published and never links to a 404.
 */
export const FURTHER_READING: Record<string, string[]> = {
  // Compare pages
  "/compare/excel": ["tender-compliance-matrix"],
  "/compare/tenderlake": ["tender-compliance-matrix"],
  "/compare/loopio": ["loopio-pricing"],
  "/compare/responsive": ["rfp-software-for-small-teams"],
  "/compare/rocketdocs": ["rfp-software-for-small-teams"],
  "/compare/chatgpt": ["chatgpt-for-tender-responses"],
  "/compare/autogenai": ["autogenai-pricing"],
  // Solutions pages
  "/solutions/education": ["tender-compliance-matrix"],
  "/solutions/local-government": [
    "insurance-and-certification-tender-requirements",
    "mandatory-vs-desirable-requirements",
  ],
  "/solutions/construction-and-facilities": [
    "insurance-and-certification-tender-requirements",
    "mandatory-vs-desirable-requirements",
  ],
  "/solutions/public-sector-health": [
    "insurance-and-certification-tender-requirements",
    "mandatory-vs-desirable-requirements",
  ],
  "/solutions/it-and-digital-services": [
    "insurance-and-certification-tender-requirements",
    "mandatory-vs-desirable-requirements",
  ],
  "/solutions/bid-consultancies": [
    "tender-addendum-changes",
    "how-to-read-a-tender-document",
    "bid-no-bid-dealbreakers",
  ],
  // Worked example
  "/examples/karu-lift-tender": ["tender-compliance-matrix"],
};

/** The published posts a page should list, in map order, duplicates removed. */
export function furtherReading(path: string): Post[] {
  const slugs = FURTHER_READING[path] ?? [];
  const seen = new Set<string>();
  const posts: Post[] = [];
  for (const slug of slugs) {
    if (seen.has(slug)) continue;
    seen.add(slug);
    const post = postBySlug(slug);
    if (post) posts.push(post);
  }
  return posts;
}

export type BlogBlock =
  | { kind: "h2"; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; text: string }
  | { kind: "faq"; items: PostFaq[] };

/** The FAQ block: a `## FAQ` section of `**Question?**` lines, answer underneath. */
export function parseFaq(markdown: string): PostFaq[] {
  const haystack = `\n${markdown}`;
  const match = /\n## FAQ\s*\n/.exec(haystack);
  if (!match) return [];
  const section = haystack.slice(match.index + match[0].length);
  const end = section.search(/\n## /);
  const faqText = end === -1 ? section : section.slice(0, end);
  const items: PostFaq[] = [];
  const chunks = faqText
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  for (const chunk of chunks) {
    const lines = chunk
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const question = /^\*\*(.+)\*\*$/.exec(lines[0] ?? "");
    if (!question) continue;
    const answer = lines
      .slice(1)
      .join(" ")
      .replace(/\*\*/g, "")
      .trim();
    if (answer) items.push({ question: question[1].trim(), answer });
  }
  return items;
}

function tableCells(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** Split a post body into renderable blocks. Line-based, no nested markup. */
export function parseBlocks(markdown: string): BlogBlock[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: BlogBlock[] = [];
  const isListStart = (line: string) => /^- /.test(line) || /^\d+\. /.test(line);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (line.startsWith("```")) {
      i += 1;
      const code: string[] = [];
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }

    if (line.startsWith("## ")) {
      const heading = line.slice(3).trim();
      i += 1;
      blocks.push({ kind: "h2", text: heading });
      if (heading.toLowerCase() === "faq") {
        const items = parseFaq(markdown);
        if (items.length) blocks.push({ kind: "faq", items });
        while (i < lines.length && !lines[i].startsWith("## ")) i += 1;
      }
      continue;
    }

    if (line.startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        rows.push(lines[i]);
        i += 1;
      }
      const head = tableCells(rows[0] ?? "");
      const body = rows
        .slice(1)
        .filter((row) => !/^\|[\s:|-]+\|$/.test(row.trim()))
        .map(tableCells);
      blocks.push({ kind: "table", head, rows: body });
      continue;
    }

    if (/^- /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^- /.test(lines[i])) {
        items.push(lines[i].slice(2).trim());
        i += 1;
      }
      blocks.push({ kind: "ul", items });
      continue;
    }

    if (/^\d+\. /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, "").trim());
        i += 1;
      }
      blocks.push({ kind: "ol", items });
      continue;
    }

    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("## ") &&
      !lines[i].startsWith("```") &&
      !lines[i].startsWith("|") &&
      !isListStart(lines[i])
    ) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ kind: "p", text: paragraph.join(" ") });
  }

  return blocks;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-12-23" -> "23 December 2026". Locale-independent on purpose. */
export function formatPostDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day || month < 1 || month > 12) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}
