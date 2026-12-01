import React, { useEffect, useMemo, useRef, useState } from "react";
import graph from "./data/graph.json";
import { Action, Title, spaceUrl } from "./shared";
import fullGraph from "./data/full-graph.json";
import counts from "./data/counts.json";
const colors = [
  "#dd3026",
  "#277660",
  "#2f5683",
  "#946411",
  "#82547c",
  "#586773",
  "#016d81",
  "#ac4823",
  "#5a5985",
  "#566226",
];
const relationKinds = {
  calls: "Роль участника в операции",
  references: "Ссылка в источнике",
  contains: "Принадлежность компонента",
  stored_in: "Учёт и хранение",
};
function prepare(data) {
  const { nodes, edges } = data;
  const groups = [...new Set(nodes.map((n) => n.group))];
  const locations = new Map();
  // Give larger groups a larger sector. The depth coordinate keeps the
  // groups distinguishable when the reader rotates the projection.
  let start = -Math.PI / 2;
  for (const [groupIndex, group] of groups.entries()) {
    const members = nodes.filter((n) => n.group === group);
    const sector = (2 * Math.PI * members.length) / nodes.length;
    members.forEach((node, i) => {
      const fraction = ((i + 1) * 0.61803398875) % 1;
      const angle = start + sector * (0.06 + fraction * 0.88);
      const radius = 0.3 + 1.48 * Math.sqrt((i + 0.5) / members.length);
      locations.set(node.id, [
        radius * Math.cos(angle),
        radius * Math.sin(angle) * 0.78,
        0.6 * Math.sin(groupIndex * 1.8 + i * 2.4),
      ]);
    });
    start += sector;
  }
  return { nodes, edges, groups, locations };
}
const simple = prepare(graph),
  full = prepare(fullGraph);
function draw(canvas, angles, zoom, selected, group, data) {
  const { nodes, edges, groups, locations } = data;
  const dense = nodes.length > 100;
  const parent = canvas.parentElement;
  const w = parent.clientWidth,
    h = parent.clientHeight,
    dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(w * dpr);
  const pixelHeight = Math.round(h * dpr);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const scale = Math.min(w / 4.15, h / 3.2) * zoom;
  const [ax, ay] = angles;
  const visible = nodes.filter((n) => !group || n.group === group);
  const ids = new Set(visible.map((n) => n.id));
  const near = new Set([
    selected,
    ...edges
      .filter((e) => e.source === selected || e.target === selected)
      .flatMap((e) => [e.source, e.target]),
  ]);
  const points = new Map();
  visible.forEach((n) => {
    const [x, y, z] = locations.get(n.id);
    const rx = x * Math.cos(ax) + z * Math.sin(ax),
      rz = -x * Math.sin(ax) + z * Math.cos(ax);
    const ry = y * Math.cos(ay) - rz * Math.sin(ay),
      depth = y * Math.sin(ay) + rz * Math.cos(ay),
      p = 4.6 / (4.6 - depth * 0.42);
    points.set(n.id, {
      x: w / 2 + rx * scale * p,
      y: h / 2 + ry * scale * p,
      z: depth,
      p,
    });
  });
  // Paint context first. The selected node's incoming and outgoing arrows stay legible in the full model.
  const relevant = edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  for (const foreground of [false, true]) {
    for (const e of relevant) {
      const active = e.source === selected || e.target === selected;
      if (active !== foreground) continue;
      const a = points.get(e.source),
        b = points.get(e.target);
      const incoming = e.target === selected;
      ctx.strokeStyle = active ? (incoming ? "#3d6376" : "#a4382b") : "#82939c";
      ctx.globalAlpha = active ? 0.94 : dense ? 0.16 : 0.42;
      ctx.lineWidth = active ? 1.8 : 1;
      ctx.setLineDash(active && incoming ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (active) {
        const angle = Math.atan2(b.y - a.y, b.x - a.x),
          t = 0.76;
        const x = a.x + (b.x - a.x) * t,
          y = a.y + (b.y - a.y) * t;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(
          x - 8 * Math.cos(angle - 0.46),
          y - 8 * Math.sin(angle - 0.46),
        );
        ctx.lineTo(
          x - 8 * Math.cos(angle + 0.46),
          y - 8 * Math.sin(angle + 0.46),
        );
        ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
      }
    }
  }
  ctx.setLineDash([]);
  const ordered = visible
    .slice()
    .sort(
      (a, b) =>
        Number(a.id === selected) - Number(b.id === selected) ||
        points.get(a.id).z - points.get(b.id).z,
    );
  ordered.forEach((n) => {
    const p = points.get(n.id),
      active = n.id === selected;
    ctx.globalAlpha = near.has(n.id) ? 1 : 0.58;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (active ? 10 : dense ? 3.5 : 6) * p.p, 0, Math.PI * 2);
    ctx.fillStyle = colors[groups.indexOf(n.group) % colors.length];
    ctx.fill();
    ctx.strokeStyle = active ? "#242f37" : "white";
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  const sn = nodes.find((n) => n.id === selected),
    s = points.get(selected);
  if (s) {
    ctx.font = "600 13px system-ui";
    const maxWidth = Math.max(100, Math.min(280, w - 24));
    const lines = [""];
    for (const word of sn.label.split(/\s+/)) {
      const last = lines.length - 1;
      const next = [lines[last], word].filter(Boolean).join(" ");
      if (lines[last] && ctx.measureText(next).width > maxWidth - 16)
        lines.push(word);
      else lines[last] = next;
    }
    const tw = Math.min(
      maxWidth,
      Math.max(...lines.map((line) => ctx.measureText(line).width)) + 16,
    );
    const th = lines.length * 17 + 8;
    const x = Math.max(4, Math.min(w - tw - 4, s.x - tw / 2));
    const y = s.y - th > 16 ? s.y - th - 13 : Math.min(h - th - 4, s.y + 14);
    ctx.fillStyle = "#25343c";
    ctx.beginPath();
    ctx.roundRect(x, y, tw, th, 4);
    ctx.fill();
    ctx.fillStyle = "white";
    lines.forEach((line, i) =>
      ctx.fillText(line, x + 8, y + 16 + i * 17, maxWidth - 16),
    );
  }
  return points;
}
export function Graph({ mode, initialNode }) {
  const data = mode === "full" && full.nodes.length ? full : simple;
  const [relation, setRelation] = useState("");
  const displayed = useMemo(
    () =>
      relation
        ? { ...data, edges: data.edges.filter((e) => e.relation === relation) }
        : data,
    [data, relation],
  );
  const { nodes, edges, groups } = displayed;
  const canvas = useRef(null),
    camera = useRef([0.05, -0.16]),
    pointer = useRef(null),
    hit = useRef(new Map()),
    requestDraw = useRef(null);
  const [zoom, sz] = useState(1),
    [group, sg] = useState(""),
    [selected, ss] = useState(
      nodes.some((n) => n.id === initialNode)
        ? initialNode
        : data === simple
          ? "crm"
          : nodes[0].id,
    );
  const visible = nodes.filter((n) => !group || n.group === group);
  const pick = (id) => {
    ss(id);
    if (group && nodes.find((n) => n.id === id)?.group !== group) sg("");
  };
  const current = nodes.find((n) => n.id === selected) || nodes[0];
  const related = edges.filter(
    (e) => e.source === selected || e.target === selected,
  );
  useEffect(() => {
    const el = canvas.current;
    let frame = null;
    const render = () => {
      frame = null;
      hit.current = draw(el, camera.current, zoom, selected, group, displayed);
    };
    function schedule() {
      if (frame === null) frame = requestAnimationFrame(render);
    }
    requestDraw.current = schedule;
    const obs = new ResizeObserver(schedule);
    obs.observe(el.parentElement);
    render();
    return () => {
      obs.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      requestDraw.current = null;
    };
  }, [zoom, selected, group, displayed]);
  function down(e) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = {
      x: e.clientX,
      y: e.clientY,
      initial: [...camera.current],
      moved: false,
    };
  }
  function move(e) {
    const p = pointer.current;
    if (!p) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      p.moved = true;
      camera.current = [p.initial[0] + dx / 135, p.initial[1] + dy / 150];
      requestDraw.current?.();
    }
  }
  function up(e) {
    const p = pointer.current;
    if (!p) return;
    pointer.current = null;
    if (!p.moved) {
      const rect = canvas.current.getBoundingClientRect();
      const close = [...hit.current]
        .map(([id, c]) => [
          id,
          Math.hypot(e.clientX - rect.left - c.x, e.clientY - rect.top - c.y),
        ])
        .sort((a, b) => a[1] - b[1]);
      if (close[0]?.[1] < 20) pick(close[0][0]);
    }
  }
  return (
    <>
      <Title context="Архитектура" title="3D-карта платформы">
        Выберите узел, чтобы увидеть его назначение и связанные действия.
        Вращайте схему мышью или пальцем. Те же узлы доступны в списке.
      </Title>
      <div className="buttons">
        <Action primary={data === simple} href="#/graph">
          Функциональная карта · 42
        </Action>
        <Action primary={data === full} href="#/graph/full">
          Полная модель · 389
        </Action>
      </div>
      <p className="muted">
        {data === full
          ? `Все ${counts.fullMap.nodes} записей и ${counts.fullMap.edges} связь исходной модели. У каждой стрелки сохранены оба узла, направление и тип отношения. Названия соответствуют карточкам справочника.`
          : "Краткая карта бизнес-процесса. Подпись выбранной связи объясняет действие между участниками."}
      </p>
      <div className="graph-filters">
        <label>
          Область
          <select
            value={group}
            onChange={(e) => {
              sg(e.target.value);
              if (e.target.value && current.group !== e.target.value)
                ss(nodes.find((n) => n.group === e.target.value).id);
            }}
          >
            <option value="">Все области</option>
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label>
          Узел
          <select value={selected} onChange={(e) => pick(e.target.value)}>
            {visible.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </label>
        {data === full && (
          <label>
            Тип связи
            <select
              value={relation}
              onChange={(e) => setRelation(e.target.value)}
            >
              <option value="">Все связи · {data.edges.length}</option>
              {Object.entries(relationKinds).map(([id, title]) => (
                <option key={id} value={id}>
                  {title} · {data.edges.filter((e) => e.relation === id).length}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="graph-box">
        <div className="graph-canvas">
          <canvas
            ref={canvas}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => {
              pointer.current = null;
            }}
            role="img"
            aria-label="Пространственная схема систем и бизнес-действий"
          />
        </div>
        <div className="graph-tools">
          <Action
            aria-label="Приблизить"
            onClick={() => sz(Math.min(data === full ? 3 : 1.9, zoom + 0.2))}
          >
            +
          </Action>
          <Action
            aria-label="Отдалить"
            onClick={() => sz(Math.max(0.6, zoom - 0.2))}
          >
            −
          </Action>
          <Action
            onClick={() => {
              camera.current = [0.05, -0.16];
              sz(1);
              requestDraw.current?.();
            }}
          >
            Сбросить вид
          </Action>
        </div>
      </div>
      <div
        className="graph-key"
        aria-label="Направление связей выбранного узла"
      >
        <span>
          <i aria-hidden="true" />
          От выбранного узла
        </span>
        <span>
          <i className="incoming" aria-hidden="true" />К выбранному узлу
        </span>
      </div>
      <div className="legend">
        {groups.map((g, i) => (
          <span key={g}>
            <i style={{ background: colors[i % colors.length] }} />
            {g}
          </span>
        ))}
      </div>
      <div className="graph-detail">
        <span className="eyebrow">{current.group}</span>
        <h2>{current.label}</h2>
        <p>{current.description}</p>
        {current.catalog && (
          <a
            className="textlink"
            href={"#/" + current.catalog + "/" + current.index}
          >
            Карточка и источник записи
          </a>
        )}
        {data === full && (
          <p className="count">
            Связей узла с учётом фильтра · {related.length}
          </p>
        )}
        <ul>
          {related.map((e, i) => {
            const other = nodes.find(
              (n) => n.id === (e.source === selected ? e.target : e.source),
            );
            return (
              <li key={i}>
                {e.source === selected ? (
                  <>
                    {current.label} · {e.label} ·{" "}
                    <button onClick={() => pick(other.id)}>
                      {other.label}
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => pick(other.id)}>
                      {other.label}
                    </button>{" "}
                    · {e.label} · {current.label}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="muted">
        Исходная документальная модель содержит 389 узлов и 901 связь. На
        функциональной карте выделены 42 объекта и 65 направленных действий. В
        каталоге операций каждая исходная строка архитектуры и реестров
        сохранена отдельно.
      </p>
      <div className="buttons">
        <Action href="#/systems">Каталог систем</Action>
        <Action href="#/operations">Все операции</Action>
        <Action href="#/article/m7">Паспорт модели</Action>
        <Action href={spaceUrl} target="_blank" rel="noreferrer">
          Первоисточник в Пространстве
        </Action>
      </div>
      <details className="coverage">
        <summary>Как распределены 901 связь</summary>
        <p>{counts.method}</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Область</th>
                <th>Архитектура</th>
                <th>Реестры</th>
                <th>Всего</th>
              </tr>
            </thead>
            <tbody>
              {counts.areas.map((a) => (
                <tr key={a.area}>
                  <td>{a.area}</td>
                  <td>{a.architecture}</td>
                  <td>{a.registers}</td>
                  <td>{a.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
