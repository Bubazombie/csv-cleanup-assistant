/** Thresholds for the deterministic analysis. Detectors receive this through their input. */
export type AnalysisConfig = {
  readonly missing: {
    /** Compared after trimming and lowercasing. */
    readonly placeholderTokens: readonly string[];
    /** Below 1 because a token such as NA can be a real value, like North America. */
    readonly placeholderConfidence: number;
  };
  readonly dominantType: {
    /** Rules that compare a value with its column need the column type to cover this share. */
    readonly minShare: number;
  };
  readonly typeMismatch: {
    readonly fixConfidence: number;
    readonly flagConfidence: number;
  };
  readonly leadingZeros: {
    readonly minDigitShare: number;
    /** The share of digit values that must have the column's usual length. */
    readonly minDominantLengthShare: number;
    readonly confidence: number;
  };
  readonly contacts: {
    /** Format checks for emails and phones are patterns, not delivery tests. */
    readonly invalidConfidence: number;
    readonly phoneFixConfidence: number;
  };
  readonly outliers: {
    /** Fewer numbers than this say too little about what is typical. */
    readonly minSampleSize: number;
    /** Tukey fences at this many interquartile ranges beyond the quartiles; 3 marks far-out values. */
    readonly iqrMultiplier: number;
    /** Catches values like a price of 1 that fences miss on skewed, positive data. */
    readonly magnitudeRatio: number;
    /** Zero or negative values are flagged when at least this share of values is positive. */
    readonly minPositiveShare: number;
    readonly confidence: number;
  };
  readonly formulaInjection: {
    /** Below 1 because the apostrophe stays in the value for readers of the file that are not spreadsheets. */
    readonly confidence: number;
  };
  readonly inconsistentVariants: {
    /** Variants with one fingerprint almost always mean the same; the most common one may still be wrong. */
    readonly confidence: number;
  };
  readonly nearDuplicates: {
    /** Only columns at least this distinct form blocks; shared low-cardinality values say little. */
    readonly blockingMinDistinctRatio: number;
    /** Larger blocks are skipped so the comparison count stays near-linear at the row limit. */
    readonly maxBlockSize: number;
    readonly minScore: number;
    readonly maxPairs: number;
  };
  readonly modelFindings: {
    /** A derivation is trusted only if it reproduces the stored value in this share of complete rows. */
    readonly derivationMinAgreement: number;
    /** Fewer complete rows than this cannot show that a derivation holds. */
    readonly derivationMinCheckedRows: number;
    /** A validation rule that flags more rows than this describes the data, not errors in it. */
    readonly validationMaxFlaggedShare: number;
  };
  readonly profile: {
    readonly topValueCount: number;
    /** A typed column needs at least this share of its non-missing values to match the type. */
    readonly minTypeShare: number;
    readonly categoricalMaxDistinct: number;
    readonly categoricalMaxDistinctRatio: number;
    /** Header names that settle values a format alone cannot, such as 80202 or 3035550123. */
    readonly headerHints: {
      readonly phone: RegExp;
      readonly postalCode: RegExp;
      readonly identifier: RegExp;
    };
  };
};

export const ANALYSIS_CONFIG: AnalysisConfig = {
  missing: {
    placeholderTokens: [
      "n/a",
      "na",
      "n.a.",
      "#n/a",
      "null",
      "nil",
      "none",
      "nan",
      "missing",
      "-",
      "--",
      "?",
    ],
    placeholderConfidence: 0.9,
  },
  dominantType: {
    minShare: 0.6,
  },
  typeMismatch: {
    fixConfidence: 0.95,
    flagConfidence: 0.8,
  },
  leadingZeros: {
    minDigitShare: 0.9,
    minDominantLengthShare: 0.8,
    confidence: 0.9,
  },
  contacts: {
    invalidConfidence: 0.9,
    phoneFixConfidence: 0.95,
  },
  outliers: {
    minSampleSize: 8,
    iqrMultiplier: 3,
    magnitudeRatio: 10,
    minPositiveShare: 0.95,
    confidence: 0.6,
  },
  formulaInjection: {
    confidence: 0.95,
  },
  inconsistentVariants: {
    confidence: 0.9,
  },
  nearDuplicates: {
    blockingMinDistinctRatio: 0.3,
    maxBlockSize: 20,
    minScore: 0.75,
    maxPairs: 50,
  },
  modelFindings: {
    derivationMinAgreement: 0.9,
    derivationMinCheckedRows: 5,
    validationMaxFlaggedShare: 0.1,
  },
  profile: {
    topValueCount: 5,
    minTypeShare: 0.5,
    categoricalMaxDistinct: 30,
    categoricalMaxDistinctRatio: 0.5,
    headerHints: {
      phone: /phone|mobile|fax|(^|[^a-z])tel([^a-z]|$)/i,
      postalCode: /zip|postal|postcode/i,
      identifier: /(^|[^a-z])(id|number|no|code|key|ref)$/i,
    },
  },
};
