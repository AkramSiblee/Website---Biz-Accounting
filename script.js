// ===========================================================================
// CRA Deadline & Document Checklist Tool
// All calculations run in the browser using the visitor's local date.
// Deadlines are general guidance based on standard CRA rules, not filed-
// specific tax advice (see disclaimer shown with the results).
// ===========================================================================

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("deadline-form");
  const selectWarning = document.getElementById("select-warning");
  const resultsSection = document.getElementById("results");
  const timelineEl = document.getElementById("timeline");
  const checklistEl = document.getElementById("checklist");
  const printBtn = document.getElementById("print-btn");

  const catPersonal = document.getElementById("cat-personal");
  const catCorporate = document.getElementById("cat-corporate");
  const catGst = document.getElementById("cat-gst");
  const catPayroll = document.getElementById("cat-payroll");

  const corporateOptions = document.getElementById("corporate-options");
  const gstOptions = document.getElementById("gst-options");
  const payrollOptions = document.getElementById("payroll-options");

  // Show/hide the sub-inputs (fiscal year-end, filing frequency, etc.)
  // whenever their parent category checkbox is toggled.
  catCorporate.addEventListener("change", () => {
    corporateOptions.classList.toggle("hidden", !catCorporate.checked);
  });
  catGst.addEventListener("change", () => {
    gstOptions.classList.toggle("hidden", !catGst.checked);
  });
  catPayroll.addEventListener("change", () => {
    payrollOptions.classList.toggle("hidden", !catPayroll.checked);
  });

  printBtn.addEventListener("click", () => window.print());

  form.addEventListener("submit", (e) => {
    e.preventDefault();

    if (!catPersonal.checked && !catCorporate.checked && !catGst.checked && !catPayroll.checked) {
      selectWarning.classList.remove("hidden");
      return;
    }
    selectWarning.classList.add("hidden");

    let deadlines = [];
    const checklistGroups = [];

    if (catPersonal.checked) {
      deadlines = deadlines.concat(getPersonalDeadlines());
      checklistGroups.push({ title: "Personal (T1)", items: PERSONAL_CHECKLIST });
    }
    if (catCorporate.checked) {
      const fyeMonth = parseInt(document.getElementById("fye-month").value, 10);
      deadlines = deadlines.concat(getCorporateDeadlines(fyeMonth));
      checklistGroups.push({ title: "Corporate (T2)", items: CORPORATE_CHECKLIST });
    }
    if (catGst.checked) {
      const frequency = document.getElementById("gst-frequency").value;
      deadlines = deadlines.concat(getGstDeadlines(frequency));
      checklistGroups.push({ title: "GST/HST", items: GST_CHECKLIST });
    }
    if (catPayroll.checked) {
      const remitterType = document.getElementById("remitter-type").value;
      deadlines = deadlines.concat(getPayrollDeadlines(remitterType));
      checklistGroups.push({ title: "Payroll", items: PAYROLL_CHECKLIST });
    }

    deadlines.sort((a, b) => a.date - b.date);

    renderTimeline(deadlines);
    renderChecklist(checklistGroups);

    resultsSection.classList.remove("hidden");
    resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // ---------------------------------------------------------------------
  // Date helpers
  // ---------------------------------------------------------------------

  function today() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  // Last calendar day of the given month (monthIndex 0-11). Handles
  // month/year rollover automatically (e.g. monthIndex 12 -> January next year).
  function lastDayOfMonth(year, monthIndex) {
    return new Date(year, monthIndex + 1, 0);
  }

  // Adds `months` to a month-end date, always landing on the last day of
  // the resulting month (avoids the classic "Jan 31 + 1 month = Mar 3" bug).
  function addMonthsKeepEndOfMonth(date, months) {
    return lastDayOfMonth(date.getFullYear(), date.getMonth() + months);
  }

  // A fixed day-of-month date (e.g. the 15th), safely rolled forward/back
  // across year boundaries via monthIndex overflow.
  function onDay(year, monthIndex, day) {
    return new Date(year, monthIndex, day);
  }

  function formatDate(date) {
    return date.toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });
  }

  // Returns true if a date is within 14 days of today (used to flag "due soon").
  function isDueSoon(date) {
    const diffDays = (date - today()) / (1000 * 60 * 60 * 24);
    return diffDays >= 0 && diffDays <= 14;
  }

  // From a list of candidate dates, keep only those on/after today,
  // sort ascending, and return the first `count`.
  function nextOccurrences(candidates, count) {
    const t = today();
    return candidates
      .filter((d) => d >= t)
      .sort((a, b) => a - b)
      .slice(0, count);
  }

  // ---------------------------------------------------------------------
  // Deadline calculators
  // ---------------------------------------------------------------------

  function getPersonalDeadlines() {
    const t = today();
    const year = t.getFullYear();

    function nextAnnual(monthIndex, day) {
      let candidate = onDay(year, monthIndex, day);
      if (candidate < t) candidate = onDay(year + 1, monthIndex, day);
      return candidate;
    }

    // RRSP deadline = 60th day after Dec 31 of the tax year. Find whichever
    // upcoming RRSP season (this tax year or last) comes next.
    function rrspDeadlineForTaxYear(taxYear) {
      const d = onDay(taxYear + 1, 0, 1); // Jan 1 of the following year
      d.setDate(d.getDate() + 59); // the 60th day
      return d;
    }
    const rrspCandidates = [rrspDeadlineForTaxYear(year - 1), rrspDeadlineForTaxYear(year)];
    const rrspNext = nextOccurrences(rrspCandidates, 1)[0] || rrspDeadlineForTaxYear(year);

    return [
      {
        date: nextAnnual(3, 30), // April 30
        label: "Personal income tax filing & payment deadline",
        desc: "T1 return and any balance owing due for most individuals.",
      },
      {
        date: nextAnnual(5, 15), // June 15
        label: "Self-employed filing deadline",
        desc: "Applies if you or your spouse are self-employed. Payment is still due April 30.",
      },
      {
        date: rrspNext,
        label: "RRSP contribution deadline",
        desc: "Last day to contribute for the prior tax year's deduction.",
      },
    ];
  }

  function getCorporateDeadlines(fyeMonth) {
    const t = today();
    const year = t.getFullYear();

    const filingCandidates = [];
    const balanceCandidates = [];

    // Check fiscal year-ends in the surrounding years to find the next
    // upcoming filing and balance-due dates.
    for (let y = year - 1; y <= year + 1; y++) {
      const fye = lastDayOfMonth(y, fyeMonth);
      filingCandidates.push(addMonthsKeepEndOfMonth(fye, 6));
      balanceCandidates.push(addMonthsKeepEndOfMonth(fye, 3));
    }

    const nextFiling = nextOccurrences(filingCandidates, 1)[0];
    const nextBalance = nextOccurrences(balanceCandidates, 1)[0];

    return [
      {
        date: nextFiling,
        label: "Corporate tax return (T2) filing deadline",
        desc: "Due 6 months after your fiscal year-end.",
      },
      {
        date: nextBalance,
        label: "Corporate income tax balance-due date",
        desc: "Due 3 months after fiscal year-end for most CCPCs (small business deduction). Some corporations have a 2-month balance-due date — confirm with us.",
      },
    ];
  }

  function getGstDeadlines(frequency) {
    const t = today();
    const year = t.getFullYear();
    const results = [];

    if (frequency === "monthly") {
      const candidates = [];
      for (let y = year - 1; y <= year + 1; y++) {
        for (let m = 0; m < 12; m++) {
          candidates.push(addMonthsKeepEndOfMonth(lastDayOfMonth(y, m), 1));
        }
      }
      nextOccurrences(candidates, 3).forEach((date) => {
        results.push({
          date,
          label: "GST/HST return & payment due (monthly)",
          desc: "Due one month after the end of the reporting period.",
        });
      });
    } else if (frequency === "quarterly") {
      const quarterEndMonths = [2, 5, 8, 11]; // Mar, Jun, Sep, Dec
      const candidates = [];
      for (let y = year - 1; y <= year + 1; y++) {
        quarterEndMonths.forEach((m) => {
          candidates.push(addMonthsKeepEndOfMonth(lastDayOfMonth(y, m), 1));
        });
      }
      nextOccurrences(candidates, 2).forEach((date) => {
        results.push({
          date,
          label: "GST/HST return & payment due (quarterly)",
          desc: "Due one month after the end of the quarter.",
        });
      });
    } else {
      // Annual filer, assumes a December 31 fiscal year-end.
      const candidates = [];
      for (let y = year - 1; y <= year + 1; y++) {
        candidates.push(addMonthsKeepEndOfMonth(lastDayOfMonth(y, 11), 3));
      }
      nextOccurrences(candidates, 1).forEach((date) => {
        results.push({
          date,
          label: "GST/HST return & payment due (annual)",
          desc: "Assumes a December 31 fiscal year-end — 3 months after year-end. If your fiscal year-end differs, confirm your exact date with us.",
        });
      });
    }

    return results;
  }

  function getPayrollDeadlines(remitterType) {
    const t = today();
    const year = t.getFullYear();
    const results = [];

    if (remitterType === "regular") {
      const candidates = [];
      for (let y = year - 1; y <= year + 1; y++) {
        for (let m = 0; m < 12; m++) {
          candidates.push(onDay(y, m + 1, 15)); // 15th of the following month
        }
      }
      nextOccurrences(candidates, 3).forEach((date) => {
        results.push({
          date,
          label: "Payroll remittance due (regular remitter)",
          desc: "Due by the 15th of the month following the month wages were paid.",
        });
      });
    } else {
      const quarterEndMonths = [2, 5, 8, 11]; // Mar, Jun, Sep, Dec
      const candidates = [];
      for (let y = year - 1; y <= year + 1; y++) {
        quarterEndMonths.forEach((m) => {
          candidates.push(onDay(y, m + 1, 15));
        });
      }
      nextOccurrences(candidates, 2).forEach((date) => {
        results.push({
          date,
          label: "Payroll remittance due (quarterly remitter)",
          desc: "Due by the 15th of the month following the end of the quarter. Only eligible small employers with a perfect compliance history qualify.",
        });
      });
    }

    return results;
  }

  // ---------------------------------------------------------------------
  // Document checklists (static reference lists)
  // ---------------------------------------------------------------------

  const PERSONAL_CHECKLIST = [
    "T4 slips (employment income)",
    "T5 slips (investment income)",
    "T4A / T4A(P) / T4A(OAS) slips",
    "RRSP contribution receipts",
    "Medical expense receipts",
    "Charitable donation receipts",
    "Tuition (T2202) forms",
    "Rental property income & expense records",
    "Self-employment income & expense records",
    "Prior year Notice of Assessment",
  ];

  const CORPORATE_CHECKLIST = [
    "Financial statements (income statement, balance sheet)",
    "General ledger / trial balance",
    "Bank statements for the fiscal year",
    "T4/T4A summaries filed",
    "Shareholder loan account details",
    "Fixed asset additions & disposals",
    "Prior year Notice of Assessment (corporate)",
    "Details of any dividends paid",
  ];

  const GST_CHECKLIST = [
    "Sales invoices/records for the period",
    "Purchase invoices with GST/HST paid",
    "Bank & credit card statements",
    "Prior GST/HST return filed",
    "Input tax credit (ITC) documentation",
  ];

  const PAYROLL_CHECKLIST = [
    "Payroll register/summary for the period",
    "Employee TD1 forms (new hires)",
    "Records of Employment (ROEs) issued",
    "Benefits & taxable allowances details",
    "Remittance confirmation from prior period",
  ];

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  function renderTimeline(deadlines) {
    timelineEl.innerHTML = "";
    deadlines.forEach((item) => {
      const div = document.createElement("div");
      div.className = "timeline-item" + (isDueSoon(item.date) ? " due-soon" : "");
      div.innerHTML = `
        <span class="timeline-date">${formatDate(item.date)}</span>
        <span class="timeline-label">${item.label}</span>
        <span class="timeline-desc">${item.desc}</span>
      `;
      timelineEl.appendChild(div);
    });
  }

  function renderChecklist(groups) {
    checklistEl.innerHTML = "";
    groups.forEach((group) => {
      const card = document.createElement("div");
      card.className = "checklist-card";
      const items = group.items.map((i) => `<li>${i}</li>`).join("");
      card.innerHTML = `<h3>${group.title}</h3><ul>${items}</ul>`;
      checklistEl.appendChild(card);
    });
  }
});
