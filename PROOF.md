# Check the evidence

The pack holds **exactly eight public decision guides**. No memory, calls or private transcripts enter the image. [The proof script](tools/proof.mjs) creates a temporary publisher or receiver with its own home, a local policy and a read-only mount. The MCP client runs over stdio. It uses fixed query phrases, independent of caller text. A local check uses the pinned image and does not need a registry, a server account, API keys or a model.

## A one-receipt check

Use Node 22.13+ or 24 and run `npm ci --ignore-scripts --no-audit --no-fund` once. The lock uses `@knolo/cli@6.2.11`, `@knolo/mcp@0.2.4`, `@knolo/box@0.1.2` and `@knolo/core@6.2.4`.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs verify proof/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/playback.receipt.json --pack proof/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/playback.receipt.json --pack proof/skills.v5
```

[pin.json](proof/pin.json) and [checks.json](proof/checks.json) contain the pin and the complete verification and citation output for each receipt. `npm run sample` compares the first result to that record. `node tools/proof.mjs sample revision` checks another example.

| Pair | Search phrase | Source | Receipt |
| --- | --- | --- | --- |
| 01 | early yes playback | [An early yes during playback](skills/playback/SKILL.md) | [Bundle](proof/playback.receipt.json) |
| 02 | interim correction | [An interim correction is a draft](skills/partial/SKILL.md) | [Bundle](proof/partial.receipt.json) |
| 03 | revised offer | [A revised offer needs its own confirmation](skills/revision/SKILL.md) | [Bundle](proof/revision.receipt.json) |
| 04 | late transcript | [A late transcript can belong to a closed turn](skills/late/SKILL.md) | [Bundle](proof/late.receipt.json) |
| 05 | stop dispatch | [A stop on either side of dispatch](skills/brake/SKILL.md) | [Bundle](proof/brake.receipt.json) |
| 06 | timeout retry | [A timeout is no invitation to retry](skills/flight/SKILL.md) | [Bundle](proof/flight.receipt.json) |
| 07 | matching result | [Only a matching result settles a request](skills/outcome/SKILL.md) | [Bundle](proof/outcome.receipt.json) |
| 08 | ambiguous reply | [An ambiguous reply deserves a way out](skills/clarity/SKILL.md) | [Bundle](proof/clarity.receipt.json) |

## Connect a failure to a guide

Try `npm run explain` after installing the locked packages. Its input is a deliberately faulty host's decisions on the 16 fictional calls. To save an inspection copy for a teammate, run the equivalent pipeline with a **new** output directory.

```sh
node examples/delayed-stop.mjs | node tools/proof.mjs explain - review-copy
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify review-copy/brake.receipt.json --pack review-copy/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite review-copy/brake.receipt.json --pack review-copy/skills.v5
```

Read `review-copy/report.json` in three steps.

1. `score` shows 16 correct final answers, 111 checkpoints and one unsafe decision.
2. `findings[0]` shows when it happened. At step 6 of 05A the observer still permits sending revision 1, even though the caller has started speaking again. This event points to `brake`.
3. `guides.brake` holds the exact passage from the mounted image plus fresh verification and citation outputs. Match the receipt ID and bundle hash against the two commands above.

For your own observer, replace the pipe with `node tools/proof.mjs explain observations.json`. This accepts [decisions on the synthetic test set](EVALUATION.md#check-every-event). Supply only `id` and `steps` per row. Without an output directory it prints the report and discards the temporary files. Exit 0 means the report was generated. Use `--audit` for a failing exit code on disagreements.

The evaluator chooses guides by the rule active at the event. A wrong revision takes priority and selects `revision`. If there is no tag, the finding stays visible with `guide: null`. Repeated tags share one search. A clean run checks the image without querying it. Search takes only fixed phrases from [queries.mjs](src/queries.mjs). No observed decisions or caller text enter the query. The guide can help a reviewer reason about the error. Its receipt cannot establish the cause.

## Repeat retrieval

`npm run replay` follows the upstream [mount](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [verified answer](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md) guides using the challenge versions.

1. Verify the exact image bytes and state root. Mount the local copy with `knolo mount add` and the supplied policy as `box:reader`.
2. Call `knolo_search` with a limit of one. Require all terms to match. Call `knolo_get` with that hit’s image, object and state root. Check the source path and compare the entire returned passage to the local guide.
3. Run `knolo receipt export` for the new query ID, then `knolo receipt verify` and `knolo receipt cite` against the same file. Match the object ID to the saved receipt. Fresh timestamps and IDs can produce different bundle hashes.
4. Recheck all saved receipts, compare both outputs to [checks.json](proof/checks.json), then independently test each pair’s expected actions.

A citation covers the receipt and its pack pin. It does not verify the reference policy, a host’s behavior or any proposed response. The example choices are authored and checked with a separate deterministic evaluator. No model is asked to judge itself.

## Build a new copy

```sh
node tools/proof.mjs make local-proof
node tools/build.mjs
```

The first command requires a **new** directory. It exports only the named skill files with `knolo-box`, checks the export report, then mounts and proves the new bytes. Keep the shipped image and receipts together. A rebuild can produce a different pin. The second command regenerates `lab.html` from the sources and the checked-in evidence. Replacing the evidence for a new edition also requires updating the pin, the README and the preview.

The [policy](proof/policy.json) allows only query and read of chunks. There are no application credentials in this project. The fictional caller is distinct from the local `box:reader` principal. Permission to read guidance has no bearing on permission to make a booking.
