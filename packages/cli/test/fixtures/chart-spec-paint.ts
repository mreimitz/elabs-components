/** Fixture for a2ui-props-mode.test.mjs: a colour field nobody has decided about. */
export interface PaintSpec {
  key: string;
  haloColor?: string;
}

/** Names that sound like paint but cannot carry one. */
export interface SafeSpec {
  matchColor?: boolean;
  style?: "solid" | "dashed";
}

export interface UntypedSpec {
  extra?: any;
}
