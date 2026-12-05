- `r_R13_v37_phone.js`: tests a v37 client and requires a v37 app fixture; neither is today's v39 app, so its old-client-only retry flow is retired.
- `g6_backend_append.js`: asserts the v38 branch's `rowsBack` reply and retry payload contract, which is absent from the live v10 backend used by today's app.
- `g6_append_again.js`: expects the v38 `rowsBack` reply contract for a repeated send, which the live v10 backend does not expose.
- `g6_backend_watch.js`: asserts v38's movable `WATCH_LIST` named range behavior, which is not in the live v10 backend and is outside this job's confirmed backend findings.
- `r_R32_one_version.js`: checks v38 rollout sequencing, v9 compatibility, and v38 watch-list rollback details that do not describe this v40 backend release; current deployment steps are checked by `v40_backend_deploy.js`.
- `r_R13_rows_back.js`: requires the v38 `rowsBack` app/backend request contract, which the live v10 backend does not expose to the v39 app.
- `r_R20_done_in_sheet.js`: hard-codes the obsolete backend v9 500-row limitation; this folder uses live backend v10, and V38-4 fixes older-day paging.
- `g6_watch_error.js`: requires v38 named-range watch-list errors and recovery, which are not part of the live v10 backend.
- `r_R8_rollback.js`: checks v38 movable watch-list rollback properties, which are not part of the live v10 backend.
g2_over15.js and g2_purge.js: retired because they expect only 15 of 17 photos to be uploaded or treat legacy saved counts as Drive proof; v40 uploads all photos and purge requires exact Drive confirmation.
