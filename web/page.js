// Draws the count. All the arithmetic is in rule.js.
"use strict";

const { BUDGET, charge, count } = globalThis.voteRule;
const $ = (selector) => document.querySelector(selector);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const proposals = [
  { text: "Open the hall on Sundays", calls: [] },
  { text: "Plant trees along the canal road", calls: [] },
  { text: "Move the meeting to Friday", calls: [] },
];
let chosen = 0;
let rule = "fixed";

/* The sheet: 10 by 10 cells, one cell per credit, ten units to a cell. */

const GAP = 0.45;
const box = (x, y, side) =>
  `M${x * 10 + GAP} ${y * 10 + GAP}h${side * 10 - 2 * GAP}v${side * 10 - 2 * GAP}h${2 * GAP - side * 10}z`;

// Fixed rule: the votes on a proposal make one square, and a call adds the band that takes its side from a to b.
function band(a, b) {
  if (a === 0) return box(0, 0, b);
  const [near, inner, outer] = [GAP, a * 10 + GAP, b * 10 - GAP];
  return `M${inner} ${near}H${outer}V${outer}H${near}V${inner}H${inner}z`;
}

// First version: every call is a square of its own, put in the first place it fits.
// When no whole square fits any more, the call takes loose cells. The area is right either way.
function place(taken, side) {
  const free = (x, y) => !taken.has(y * 10 + x);
  const cells = (x, y) => Array.from({ length: side * side }, (_, i) => [x + (i % side), y + Math.floor(i / side)]);
  for (let y = 0; y <= 10 - side; y++) {
    for (let x = 0; x <= 10 - side; x++) {
      const block = cells(x, y);
      if (!block.every(([cx, cy]) => free(cx, cy))) continue;
      block.forEach(([cx, cy]) => taken.add(cy * 10 + cx));
      return { d: box(x, y, side), at: [x + side / 2, y + side / 2], size: 2.5 + 1.8 * side };
    }
  }
  const loose = [];
  for (let i = 0; i < BUDGET && loose.length < side * side; i++) if (!taken.has(i)) loose.push(i);
  loose.forEach((i) => taken.add(i));
  const [first] = loose;
  return {
    d: loose.map((i) => box(i % 10, Math.floor(i / 10), 1)).join(""),
    at: [(first % 10) + 0.5, Math.floor(first / 10) + 0.5],
    size: 4.3,
    loose: true,
  };
}

function layOut(calls, results, next) {
  const taken = new Set();
  let cast = 0;
  const tiles = [];
  calls.forEach(({ support, votes }, i) => {
    if (results[i].refused) return;
    const shape = rule === "fixed" ? { d: band(cast, cast + votes) } : place(taken, votes);
    cast += votes;
    tiles.push({ ...shape, support, votes, upTo: cast });
  });
  const ghost = next && (rule === "fixed" ? band(cast, cast + next) : place(taken, next).d);
  return { tiles, ghost };
}

const tilePath = ({ d, support }, i, fresh) =>
  `<path class="${support ? "for" : "against"}${i >= fresh ? " fresh" : ""}" style="--i:${i - fresh}" d="${d}"/>`;

const HOLES = Array.from({ length: 33 }, (_, i) => -3 + (106 / 32) * i)
  .flatMap((t) => [[t, -3], [t, 103], [-3, t], [103, t]])
  .map(([x, y]) => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="1"/>`)
  .join("");
const PERFORATION = Array.from({ length: 9 }, (_, i) => `M0 ${(i + 1) * 10}H100M${(i + 1) * 10} 0V100`).join("");

function sheet({ tiles, ghost }, fresh) {
  const numbers = [];
  if (rule === "fixed") {
    for (let n = 1; n <= 10; n++) {
      const under = tiles.find((tile) => n <= tile.upTo);
      numbers.push(`<text class="side" x="${n * 10 - 5}" y="-4.8">${n}</text>`);
      numbers.push(`<text class="area ${under ? (under.support ? "on-for" : "on-against") : ""}" x="${n * 10 - 1.5}" y="${n * 10 - 1.9}">${n * n}</text>`);
    }
  } else {
    for (const { at, size, votes, support } of tiles) {
      numbers.push(`<text class="call ${support ? "on-for" : "on-against"}" style="font-size:${size}px" x="${at[0] * 10}" y="${at[1] * 10 + size * 0.36}">${votes}</text>`);
    }
  }
  return `<path class="paper" d="M-3-3h106v106H-3z"/><g class="holes">${HOLES}</g>
    ${tiles.map((tile, i) => tilePath(tile, i, fresh)).join("")}
    <path class="perforation" d="${PERFORATION}"/>
    ${ghost ? `<path class="ghost" d="${ghost}"/>` : ""}${numbers.join("")}`;
}

/* The rest of the form. */

$(".proposals").insertAdjacentHTML("beforeend", proposals.map(({ text }, i) => `
  <label>
    <input type="radio" name="proposal" value="${i}"${i === chosen ? " checked" : ""}>
    <svg viewBox="-2 -2 104 104" aria-hidden="true"></svg>
    <span class="proposal-text">${text}</span> <span class="tally"></span>
  </label>`).join(""));

/** Draw everything again. `fresh` is the first tile to ink in, for the calls the visitor has just made. */
function draw(fresh = Infinity) {
  const { calls } = proposals[chosen];
  const next = Number($("#votes").value);
  const now = count(rule, calls);
  const cast = now.votesFor + now.votesAgainst;
  const left = BUDGET - now.spent;
  const cost = charge[rule](next, cast);
  const fits = cost <= left;

  const layout = layOut(calls, now.results, fits ? next : 0);
  $("#sheet").innerHTML = sheet(layout, fresh === "last" ? layout.tiles.length - 1 : fresh);
  $("#sheet").setAttribute("aria-label",
    `A sheet of 100 credits. ${plural(cast, "vote")} counted, ${plural(now.spent, "credit")} spent, ${rule === "fixed" ? "drawn as one square" : "drawn as one square for each call"}.`);
  $("#caption").textContent = rule === "fixed"
    ? "One square for the whole proposal: its side is your votes, its area is your credits."
    : layout.tiles.some((tile) => tile.loose)
      ? "One square for each call, or loose credits where no square fits. The number is the votes it bought."
      : "One square for each call: the number is the votes it bought, its area is the credits.";
  $("#left").textContent = `${plural(left, "credit")} left`;

  for (const name of ["fixed", "old"]) {
    const { votesFor, votesAgainst, spent, results } = count(name, calls);
    const refused = results.filter((r) => r.refused).length;
    const votes = votesFor + votesAgainst;
    $(`[data-figures=${name}]`).innerHTML =
      `<span class="votes"><b>${votes}</b> ${votes === 1 ? "vote" : "votes"}</span> <span>${plural(spent, "credit")}</span> <span class="${refused ? "refused" : ""}">${refused} refused</span>`;
  }

  document.querySelectorAll(".proposals label").forEach((label, i) => {
    const own = count(rule, proposals[i].calls);
    label.querySelector("svg").innerHTML = `<path class="paper" d="M-1-1h102v102H-1z"/>` +
      layOut(proposals[i].calls, own.results).tiles.map((tile, t) => tilePath(tile, t, Infinity)).join("");
    label.querySelector(".tally").textContent = `${own.votesFor} for, ${own.votesAgainst} against`;
  });

  const more = rule === "fixed" && cast > 0;
  $("#price").textContent = `${next}${more ? " more" : ""} ${next === 1 ? "vote" : "votes"} ${fits ? "will" : "would"} cost ${plural(cost, "credit")}`;
  const total = cast + next;
  $("#working").textContent = !fits
    ? `You have ${left} left, so it would be refused.`
    : more
      ? `${total} × ${total} is ${total * total}, less the ${now.spent} you have paid.`
      : `${next} × ${next} is ${next * next}${rule === "old" && calls.length ? ", whatever you cast before" : ""}.`;
}

function say(text, refused = false) {
  $("#said").textContent = text;
  $("#said").classList.toggle("refused", refused);
  $("#both").textContent = text && bothTotals(proposals[chosen].calls);
}

function sayCount(sent) {
  const { results } = count(rule, proposals[chosen].calls);
  const counted = results.filter((r) => !r.refused).length;
  say(`${plural(sent, "call")} sent: ${counted} counted, ${sent - counted} refused.`);
}

// Both totals, next to the buttons: on a phone the two rule rows are off the screen when a button is pressed.
function bothTotals(calls) {
  if (!calls.length) return "";
  const [fixed, old] = ["fixed", "old"].map((name) => count(name, calls)).map((c) => c.votesFor + c.votesAgainst);
  return fixed === old
    ? `Both rules give ${plural(fixed, "vote")}.`
    : `Fixed rule: ${plural(fixed, "vote")}. First version: ${old}.`;
}

$("#votes").addEventListener("input", () => draw());

$(".proposals").addEventListener("change", (event) => {
  chosen = Number(event.target.value);
  say("");
  draw();
});

$(".rules").addEventListener("change", (event) => {
  rule = event.target.value;
  const sent = proposals[chosen].calls.length;
  if (sent) sayCount(sent); else say("");
  draw(0);
});

document.querySelectorAll(".vote").forEach((button) => button.addEventListener("click", () => {
  const { calls } = proposals[chosen];
  const votes = Number($("#votes").value);
  const support = button.dataset.support === "true";
  calls.push({ support, votes });
  const { cost, refused } = count(rule, calls).results.at(-1);
  if (refused) say(`Refused: ${refused.toLowerCase()}.`, true);
  else say(`Counted: ${plural(votes, "vote")} ${support ? "for" : "against"}, ${plural(cost, "credit")}.`);
  draw(refused ? Infinity : "last");
}));

document.querySelectorAll("[data-split]").forEach((button) => button.addEventListener("click", () => {
  const [times, votes] = button.dataset.split.split(" ").map(Number);
  proposals[chosen].calls = Array.from({ length: times }, () => ({ support: true, votes }));
  if (times) sayCount(times); else say("This proposal is empty again.");
  draw(0);
}));

// After Back, the browser can fill in the old choices again once this script has run. The calls are gone by then,
// so take the rule, the proposal and the slider from the controls and never from the defaults above.
addEventListener("pageshow", () => {
  rule = $("[name=rule]:checked").value;
  chosen = Number($("[name=proposal]:checked").value);
  draw();
});

draw();
