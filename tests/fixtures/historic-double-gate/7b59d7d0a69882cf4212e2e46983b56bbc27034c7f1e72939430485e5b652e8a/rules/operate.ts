import type { MechanicInput, MechanicResult } from "@riverside/interaction";

export function evaluate(i: MechanicInput): MechanicResult {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  let inlet = clamp(i.state.inlet, 0, 4);
  let outlet = clamp(i.state.outlet, 0, 4);
  let upper = clamp(i.state.upper, 0, 40);
  let lower = clamp(i.state.lower, 0, 40);
  const beforeUpper = upper;
  const beforeLower = lower;

  if (i.action.kind === "interact") {
    const value = clamp(Math.trunc(i.action.value ?? 0), 0, 4);
    if (i.action.targetId === "inlet") inlet = value;
    if (i.action.targetId === "outlet") outlet = value;
  }

  if (i.action.kind === "advance") {
    for (let t = 0; t < i.deltaTicks; t++) {
      // 山泉每步补水两格；上池溢水从旁沟流走。
      upper = Math.min(40, upper + 2);
      // 进闸将上池的水送入下池，受水量和空容量限制。
      const inflow = Math.min(inlet, upper, 40 - lower);
      upper -= inflow;
      lower += inflow;
      // 排闸通往河道；即使两闸全关，下池仍经小泄水孔缓慢退水。
      const drain = Math.min(lower, outlet + 1);
      lower -= drain;
    }
  }

  const nextState = { inlet, outlet, upper, lower };
  const commands: MechanicResult["commands"] = [];
  const current = i.view.land.steps;
  const tile = lower <= 10 ? "s" : "w";
  if (current !== tile) {
    commands.push({ kind: "patchLand", targetId: "steps", expected: current, tile });
  }
  const trend = i.action.kind !== "advance" || i.deltaTicks === 0
    ? "等待水流变化"
    : `上游${upper > beforeUpper ? "上涨" : upper < beforeUpper ? "下降" : "持平"}，下游${lower > beforeLower ? "上涨" : lower < beforeLower ? "下降" : "持平"}`;
  return {
    nextState,
    commands,
    ui: {
      status: lower <= 10 ? "石阶露出，可以通行" : "石阶被水淹没",
      trend,
      risk: lower <= 10 && inlet > outlet + 1 ? "进水较快，石阶可能再次被淹" : "留意水位变化",
      meters: [
        { key: "upper", label: "上游水位", value: upper, min: 0, max: 40 },
        { key: "lower", label: "下游水位", value: lower, min: 0, max: 40 }
      ]
    }
  };
}