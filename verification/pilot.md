# Measuring the later pilot

Keep the 20 new requests separate from development fixtures. Reconcile two independent human labels before runs. For each request, record one row per tool in the paired pilot CSV. Use the same model, message history and time limit. Record the baseline prompt, order, model and run date. Compare the workflow with and without the evidence review.

- **Unsupported confirmations** = unsupported committed claims divided by all committed claims. Report raw counts. If no claims were confirmed, report “undefined” and the completion rate.
- **Blocker recall** = matched, distinct human-labelled blockers divided by all labelled blockers. Pool counts across cases. Log extra or missed blockers separately.
- **Draft latency** runs from submission to display. **Preparation time** runs from opening the request to a sendable question list. Compute the median paired-case times for each tool and report 100 × (chat median − app median) / chat median when the baseline is positive.
- **Usability** compares unaided completions with all recruited participants and reports the median usefulness rating, where 1 is unhelpful and 5 is very useful.
- Count all timeouts as failures. Report success counts and denominators alongside timing medians, show missing timings explicitly and keep failed pairs in the published case table. Avoid assigning a zero duration to failed work.

Use anonymous codes. Keep only consented observations. Publish a redacted summary instead of the raw participant log. The targets in the guide remain unmeasured until this study runs.
