import { createTailwindMerge } from "tailwind-merge";

/**
 * Which of our classes set the same thing, so that the later one wins (`cn`). tailwind-merge comes with a table of all
 * of Tailwind, 5 KB on every page; this one has what the app uses. class-merge.test.ts holds it against the full one for
 * every class in the code, and says so when a new class isn't in here.
 */

type Test = (v: string) => boolean;
type Rule = string | Test;
/** group: where its classes start, and what follows ("" for nothing). */
type Groups = Record<string, (string | Record<string, Rule[]>)[]>;

const any: Test = () => true;
const number: Test = (v) => /^\d+(\.\d+)?$/.test(v);
const size: Test = (v) => /^\d*(xs|sm|md|lg|xl)$/.test(v);
/** `[…]` with a length in it. A colour can have percentages too. */
const length: Test = (v) => /^\[.*(\d(%|px|r?em|[sdl]?v[hwib]|cq[a-z]+|lh|ch)|\b(calc|min|max|clamp)\()/.test(v) && !/^\[(rgb|hsl|hwb|ok|lab|lch|color|light-dark)/.test(v);

const words = (s: string) => s.split(" ");

/** `name-…` is one group, whatever follows. */
const PLAIN = words(
  "aspect columns break-after break-before break-inside float clear overflow overflow-x overflow-y overscroll overscroll-x overscroll-y inset inset-x inset-y top right bottom left start end z basis order grid-cols grid-rows col col-start col-end row row-start row-end grid-flow auto-cols auto-rows gap gap-x gap-y justify justify-items justify-self items self place-content place-items place-self p px py pt pr pb pl ps pe m mx my mt mr mb ml ms me space-x space-y size w h min-w min-h max-w max-h tracking leading line-clamp underline-offset whitespace hyphens align indent outline-offset opacity mix-blend brightness contrast saturate zoom duration ease delay animate scale scale-x scale-y rotate origin translate translate-x translate-y accent appearance caret cursor pointer-events select will-change scroll-m scroll-mx scroll-my scroll-mt scroll-mr scroll-mb scroll-ml scroll-p scroll-px scroll-py scroll-pt scroll-pr scroll-pb scroll-pl fill",
);
/** `name` alone belongs to it too. */
const ALONE = words("grow shrink rounded rounded-t rounded-r rounded-b rounded-l rounded-tl rounded-tr rounded-br rounded-bl blur backdrop-blur grayscale invert filter transform transition resize divide-x divide-y");
const SIDES = ["", "-x", "-y", "-t", "-r", "-b", "-l"];

/** group: the groups it takes the place of as well. */
const OVER = {
  overflow: "overflow-x overflow-y",
  overscroll: "overscroll-x overscroll-y",
  inset: "inset-x inset-y start end top right bottom left",
  "inset-x": "start end right left",
  "inset-y": "top bottom",
  flex: "basis grow shrink",
  gap: "gap-x gap-y",
  p: "px py ps pe pt pr pb pl",
  px: "ps pe pr pl",
  py: "pt pb",
  m: "mx my ms me mt mr mb ml",
  mx: "ms me mr ml",
  my: "mt mb",
  size: "w h",
  "font-size": "leading",
  "line-clamp": "display overflow",
  rounded: "rounded-t rounded-r rounded-b rounded-l rounded-tl rounded-tr rounded-br rounded-bl",
  "rounded-t": "rounded-tl rounded-tr",
  "rounded-r": "rounded-tr rounded-br",
  "rounded-b": "rounded-br rounded-bl",
  "rounded-l": "rounded-tl rounded-bl",
  "border-w": "border-w-x border-w-y border-w-t border-w-r border-w-b border-w-l",
  "border-w-x": "border-w-r border-w-l",
  "border-w-y": "border-w-t border-w-b",
  "border-color": "border-color-x border-color-y border-color-t border-color-r border-color-b border-color-l",
  "border-color-x": "border-color-r border-color-l",
  "border-color-y": "border-color-t border-color-b",
  translate: "translate-x translate-y",
  "scroll-m": "scroll-mx scroll-my scroll-mt scroll-mr scroll-mb scroll-ml",
  "scroll-mx": "scroll-mr scroll-ml",
  "scroll-my": "scroll-mt scroll-mb",
  "scroll-p": "scroll-px scroll-py scroll-pt scroll-pr scroll-pb scroll-pl",
  "scroll-px": "scroll-pr scroll-pl",
  "scroll-py": "scroll-pt scroll-pb",
  touch: "touch-x touch-y",
  "touch-x": "touch",
  "touch-y": "touch",
  "tabular-nums": "normal-nums",
  ordinal: "normal-nums",
  "normal-nums": "tabular-nums ordinal",
};

function groups(): Groups {
  const all: Groups = {
    display: words("block inline-block inline flex inline-flex table table-cell table-row grid inline-grid contents list-item flow-root hidden"),
    position: words("static fixed absolute relative sticky"),
    visibility: words("visible invisible collapse"),
    sr: words("sr-only not-sr-only"),
    isolation: words("isolate isolation-auto"),
    container: ["container"],
    "container-type": [{ "@container": ["", any] }],
    box: words("box-border box-content"),
    "flex-direction": words("flex-row flex-row-reverse flex-col flex-col-reverse"),
    "flex-wrap": words("flex-wrap flex-nowrap flex-wrap-reverse"),
    flex: [{ flex: [any] }],
    content: [{ content: ["none", (v) => /^[[(]/.test(v)] }],
    "align-content": [{ content: [any] }],
    "object-fit": words("object-contain object-cover object-fill object-none object-scale-down"),
    "object-position": [{ object: [any] }],
    // Text
    "text-alignment": words("text-left text-center text-right text-justify text-start text-end"),
    "text-wrap": words("text-wrap text-nowrap text-balance text-pretty"),
    "text-overflow": words("truncate text-ellipsis text-clip"),
    "font-size": [{ text: ["base", size, length] }],
    "text-color": [{ text: [any] }],
    "text-transform": words("uppercase lowercase capitalize normal-case"),
    "text-decoration": words("underline overline line-through no-underline"),
    "text-decoration-thickness": [{ decoration: ["auto", "from-font", number, length] }],
    "text-decoration-color": [{ decoration: [any] }],
    "font-style": words("italic not-italic"),
    "font-family": words("font-sans font-serif font-mono"),
    "font-weight": [{ font: [any] }],
    "normal-nums": ["normal-nums"],
    "tabular-nums": words("tabular-nums proportional-nums"),
    ordinal: ["ordinal"],
    break: words("break-normal break-words break-all break-keep"),
    wrap: words("wrap-break-word wrap-anywhere wrap-normal"),
    "list-style-position": words("list-inside list-outside"),
    "list-style-type": [{ list: [any] }],
    // Surfaces and lines
    "bg-size": words("bg-auto bg-cover bg-contain"),
    "bg-position": words("bg-center bg-top bg-bottom bg-left bg-right"),
    "bg-color": [{ bg: [any] }],
    "border-style": words("border-solid border-dashed border-dotted border-double border-hidden border-none"),
    "outline-style": words("outline-solid outline-dashed outline-dotted outline-double outline-none outline-hidden"),
    "outline-w": [{ outline: ["", number, length] }],
    "outline-color": [{ outline: [any] }],
    "divide-color": [{ divide: [any] }],
    "ring-w": [{ ring: ["", number, length] }],
    "ring-color": [{ ring: [any] }],
    shadow: [{ shadow: ["", "none", size, (v) => v[0] === "["] }],
    "stroke-w": [{ stroke: [number, length] }],
    stroke: [{ stroke: [any] }],
    // Touch
    touch: words("touch-auto touch-none touch-manipulation"),
    "touch-x": words("touch-pan-x touch-pan-left touch-pan-right"),
    "touch-y": words("touch-pan-y touch-pan-up touch-pan-down"),
    "snap-align": words("snap-start snap-end snap-center snap-align-none"),
    "snap-type": words("snap-none snap-x snap-y snap-both"),
  };
  for (const name of PLAIN) all[name] = [{ [name]: [any] }];
  for (const name of ALONE) all[name] = [{ [name]: ["", any] }];
  for (const side of SIDES) {
    all[`border-w${side}`] = [{ [`border${side}`]: ["", number, length] }];
    all[`border-color${side}`] = [{ [`border${side}`]: [any] }];
  }
  return all;
}

export const mergeClasses = createTailwindMerge(() => ({
  cacheSize: 500,
  theme: {},
  classGroups: groups(),
  conflictingClassGroups: Object.fromEntries(Object.entries(OVER).map(([group, over]) => [group, words(over)])),
  conflictingClassGroupModifiers: {},
  postfixLookupClassGroups: ["container-type"],
  orderSensitiveModifiers: words("* ** after backdrop before file marker placeholder selection"),
}));
