// Orthogonal tracks run through the gutters between measured HTML nodes.
const grid = (n) => Math.round(n * 4) / 4;

function port(node, side, index, count) {
  const part = (index + 1) / (count + 1) - 0.5;
  const vertical = side === "top" || side === "bottom";
  const x = vertical
    ? node.x + part * node.width
    : node.x + ((side === "left" ? -1 : 1) * node.width) / 2;
  const y = vertical
    ? node.y + ((side === "top" ? -1 : 1) * node.height) / 2
    : node.y + part * node.height;
  const lead = 8;
  return [
    { x: grid(x), y: grid(y) },
    {
      x: grid(x + (vertical ? 0 : side === "left" ? -lead : lead)),
      y: grid(y + (!vertical ? 0 : side === "top" ? -lead : lead)),
    },
  ];
}

function simplify(points) {
  const result = [];
  for (const p of points) {
    const b = result.at(-1),
      a = result.at(-2);
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)))
      result.pop();
    result.push(p);
  }
  return result;
}

function cornerRadius(a, b, c) {
  return Math.min(
    8,
    Math.hypot(a.x - b.x, a.y - b.y) / 2,
    Math.hypot(c.x - b.x, c.y - b.y) / 2,
  );
}

// Each later crossing gets a small bridge. Endpoints and elbow tangents are excluded.
export function inkRoutes(routes) {
  const earlier = [];
  return routes.map((points) => {
    const route = simplify(points);
    let path = "M" + route[0].x + " " + route[0].y;
    const segments = [];
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i],
        next = route[i + 1];
      const dx = Math.sign(b.x - a.x),
        dy = Math.sign(b.y - a.y);
      const horizontal = dy === 0;
      const startRadius = i > 1 ? cornerRadius(route[i - 2], a, b) : 0;
      const r = next ? cornerRadius(a, b, next) : 0;
      const start = horizontal
        ? a.x + dx * startRadius
        : a.y + dy * startRadius;
      const end = horizontal ? b.x - dx * r : b.y - dy * r;
      const low = Math.min(start, end),
        high = Math.max(start, end),
        level = horizontal ? a.y : a.x;
      const crossings = [
        ...new Set(
          earlier
            .filter(
              (o) =>
                o.horizontal !== horizontal &&
                o.level > low + 3 &&
                o.level < high - 3 &&
                level > o.low + 2 &&
                level < o.high - 2,
            )
            .map((o) => o.level),
        ),
      ].sort((v, w) => (v - w) * (dx || dy));
      crossings.forEach((v, j) => {
        const radius = Math.min(
          5,
          Math.abs(v - (crossings[j - 1] ?? start)) / 2,
          Math.abs(v - (crossings[j + 1] ?? end)) / 2,
        );
        const x = horizontal ? v : level,
          y = horizontal ? level : v;
        path += ` L${x - dx * radius} ${y - dy * radius} A${radius} ${radius} 0 0 1 ${x + dx * radius} ${y + dy * radius}`;
      });
      path += ` L${b.x - dx * r} ${b.y - dy * r}`;
      if (next)
        path += ` Q${b.x} ${b.y} ${b.x + Math.sign(next.x - b.x) * r} ${b.y + Math.sign(next.y - b.y) * r}`;
      segments.push({ horizontal, level, low, high });
    }
    earlier.push(...segments);
    return path;
  });
}

function trackBetween(a, b, obstacles, used, width, height) {
  const unique = (values) =>
    [...new Set(values.map(grid))].sort((a, b) => a - b);
  const xs = unique([
    4,
    width - 4,
    a.x,
    b.x,
    (a.x + b.x) / 2,
    ...obstacles.flatMap((r) => [r.l, r.r]),
  ]);
  const ys = unique([
    4,
    height - 4,
    a.y,
    b.y,
    (a.y + b.y) / 2,
    ...obstacles.flatMap((r) => [r.t, r.b]),
  ]);
  const nx = xs.length;
  const index = (p) => ys.indexOf(p.y) * nx + xs.indexOf(p.x);
  const start = index(a),
    end = index(b);
  const at = (i) => ({ x: xs[i % nx], y: ys[Math.floor(i / nx)] });
  const queue = [{ cell: start, axis: 0, cost: 0, key: -1, score: 0 }];
  const distance = new Map(),
    prev = new Map();
  while (queue.length) {
    queue.sort((a, b) => b.score - a.score);
    const current = queue.pop(),
      p = at(current.cell);
    if (current.cost > (distance.get(current.key) ?? Infinity)) continue;
    if (current.cell === end) {
      const result = [p];
      let key = current.key;
      while (prev.has(key)) {
        const before = prev.get(key);
        result.push(at(before.cell));
        key = before.key;
      }
      return result.reverse();
    }
    const col = current.cell % nx;
    const adjacent = [
      col > 0 && current.cell - 1,
      col + 1 < nx && current.cell + 1,
      current.cell - nx,
      current.cell + nx,
    ];
    for (const cell of adjacent) {
      if (cell === false || cell < 0 || cell >= nx * ys.length) continue;
      const q = at(cell),
        horizontal = p.y === q.y;
      const lo = horizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y);
      const hi = horizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y);
      if (
        obstacles.some((r) =>
          horizontal
            ? p.y > r.t && p.y < r.b && lo < r.r && hi > r.l
            : p.x > r.l && p.x < r.r && lo < r.b && hi > r.t,
        )
      )
        continue;
      const level = horizontal ? p.y : p.x,
        axis = horizontal ? 1 : 2;
      let cost =
        current.cost +
        hi -
        lo +
        (current.axis && axis !== current.axis ? 15 : 0);
      for (const track of used) {
        if (track.axis === axis && track.level === level)
          cost +=
            5 * Math.max(0, Math.min(hi, track.hi) - Math.max(lo, track.lo));
        if (
          track.axis !== axis &&
          track.level > lo &&
          track.level < hi &&
          level > track.lo &&
          level < track.hi
        )
          cost += 26;
      }
      const key = cell * 3 + axis;
      if (cost >= (distance.get(key) ?? Infinity)) continue;
      distance.set(key, cost);
      prev.set(key, current);
      queue.push({
        cell,
        axis,
        key,
        cost,
        score: cost + Math.abs(q.x - b.x) + Math.abs(q.y - b.y),
      });
    }
  }
  throw new Error("No diagram gutter connects the selected ports");
}

export function routeEdges(nodes, edges, direction, width, height) {
  const boxes = new Map(nodes.map((n) => [n.id, n]));
  const obstacles = nodes.map((n) => ({
    l: grid(n.x - n.width / 2 - 6),
    r: grid(n.x + n.width / 2 + 6),
    t: grid(n.y - n.height / 2 - 6),
    b: grid(n.y + n.height / 2 + 6),
  }));
  const ports = new Map(),
    used = [];
  const endpoints = edges.map(({ from, to }) => {
    const a = boxes.get(from),
      b = boxes.get(to);
    const lr = direction === "LR",
      delta = lr ? b.x - a.x : b.y - a.y;
    const forward = delta > 0;
    const source = lr
      ? forward
        ? "right"
        : "left"
      : forward
        ? "bottom"
        : "top";
    const target = lr
      ? forward
        ? "left"
        : "right"
      : forward
        ? "top"
        : "bottom";
    function attach(node, side, peer) {
      const tag = node.id + ":" + side,
        end = { node, side, order: lr ? peer.y : peer.x };
      if (!ports.has(tag)) ports.set(tag, []);
      ports.get(tag).push(end);
      return end;
    }
    return [attach(a, source, b), attach(b, target, a)];
  });
  for (const group of ports.values()) {
    group.sort((a, b) => a.order - b.order);
    group.forEach((end, i) => {
      end.points = port(end.node, end.side, i, group.length);
    });
  }
  return endpoints.map(([from, to]) => {
    const [a, start] = from.points,
      [b, end] = to.points;
    const points = simplify([
      a,
      ...trackBetween(start, end, obstacles, used, width, height),
      b,
    ]);
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1],
        q = points[i],
        horizontal = p.y === q.y;
      used.push({
        axis: horizontal ? 1 : 2,
        level: horizontal ? p.y : p.x,
        lo: horizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y),
        hi: horizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y),
      });
    }
    return points;
  });
}
