# ADR 3: Split conformal prediction decides what is investigated

**Status:** accepted

**Context.** An anomaly score has no natural threshold. Choosing one by eye, or on defects, promises nothing.

**Decision.** Keep good photos aside for calibration. For a new photo, the p-value is the share of calibration scores at least as high as its own, counting itself. At or below the target rate (5%) the part is investigated.

**What this guarantees.** If new good photos come from the same source as the calibration photos, the false-alarm rate is at most the target on average over calibration sets. It does not bound missed defects, and it does not hold for one particular calibration set exactly. So missed defects are always reported next to false alarms, and a drift test watches the assumption.

**Consequences.** With n calibration photos the strictest possible target is 1/(n+1). A p-value is not the probability of a defect, and the interface says so.
