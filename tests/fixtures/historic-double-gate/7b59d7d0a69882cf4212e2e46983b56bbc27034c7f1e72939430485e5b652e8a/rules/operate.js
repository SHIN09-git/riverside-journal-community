var RiverProgram = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var stdin_exports = {};
  __export(stdin_exports, {
    evaluate: () => evaluate
  });
  function evaluate(i) {
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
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
        upper = Math.min(40, upper + 2);
        const inflow = Math.min(inlet, upper, 40 - lower);
        upper -= inflow;
        lower += inflow;
        const drain = Math.min(lower, outlet + 1);
        lower -= drain;
      }
    }
    const nextState = { inlet, outlet, upper, lower };
    const commands = [];
    const current = i.view.land.steps;
    const tile = lower <= 10 ? "s" : "w";
    if (current !== tile) {
      commands.push({ kind: "patchLand", targetId: "steps", expected: current, tile });
    }
    const trend = i.action.kind !== "advance" || i.deltaTicks === 0 ? "\u7B49\u5F85\u6C34\u6D41\u53D8\u5316" : `\u4E0A\u6E38${upper > beforeUpper ? "\u4E0A\u6DA8" : upper < beforeUpper ? "\u4E0B\u964D" : "\u6301\u5E73"}\uFF0C\u4E0B\u6E38${lower > beforeLower ? "\u4E0A\u6DA8" : lower < beforeLower ? "\u4E0B\u964D" : "\u6301\u5E73"}`;
    return {
      nextState,
      commands,
      ui: {
        status: lower <= 10 ? "\u77F3\u9636\u9732\u51FA\uFF0C\u53EF\u4EE5\u901A\u884C" : "\u77F3\u9636\u88AB\u6C34\u6DF9\u6CA1",
        trend,
        risk: lower <= 10 && inlet > outlet + 1 ? "\u8FDB\u6C34\u8F83\u5FEB\uFF0C\u77F3\u9636\u53EF\u80FD\u518D\u6B21\u88AB\u6DF9" : "\u7559\u610F\u6C34\u4F4D\u53D8\u5316",
        meters: [
          { key: "upper", label: "\u4E0A\u6E38\u6C34\u4F4D", value: upper, min: 0, max: 40 },
          { key: "lower", label: "\u4E0B\u6E38\u6C34\u4F4D", value: lower, min: 0, max: 40 }
        ]
      }
    };
  }
  return __toCommonJS(stdin_exports);
})();
