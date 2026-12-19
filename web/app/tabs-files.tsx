import type { ReactNode } from "react";
import { failed, go, useJson } from "./lib.tsx";
import { pathOf, type Route } from "./nav.ts";

/** The 장부, 머신 and 일정 tabs: the same screens as the old board's (board-ledger/machines/timeline-html.ts). */

type Step = { at: string; status: string; by: "lead" | "lane" | "bot"; note?: string };
type Entry = {
  id: string;
  at: string;
  said: string;
  to: string;
  status: string;
  result: string;
  links: string[];
  lane?: string;
  bot?: string;
  rev: number;
  path: Step[];
};
type Ledger = { statuses: [string, string][]; entries: Entry[] };

const KST = 9 * 3_600_000;
const WEEK = "일월화수목금토";
const BY = { lead: "lead", lane: "lane", bot: "봇" } as const;
const dayOf = (iso: string): string => new Date(Date.parse(iso) + KST).toISOString().slice(0, 10);
const hm = (iso: string): string => new Date(Date.parse(iso) + KST).toISOString().slice(11, 16);
const short = (l: string): string =>
  l.replace(/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/(\d+).*$/, "PR #$1").replace(/^https:\/\//, "");
const isOpen = (e: Entry): boolean => e.status !== "done" && e.status !== "dropped";

function LedgerDetail({ e, label, picked }: { e: Entry; label: Map<string, string>; picked: boolean }): ReactNode {
  return (
    <section className={picked ? "lgd" : "lgd auto"} aria-label="고른 줄">
      <span className="meta">
        {e.id} · {dayOf(e.at).slice(5).replace("-", "/")} {hm(e.at)} · rev {e.rev}
      </span>
      <h3>{e.said}</h3>
      <dl>
        <dt>상태</dt>
        <dd>
          <span className={`lgs s-${e.status}`}>{label.get(e.status)}</span>
        </dd>
        <dt>어디로</dt>
        <dd>{e.to || "lead 직접"}</dd>
        <dt>결과</dt>
        <dd>{e.result || "—"}</dd>
        <dt>링크</dt>
        <dd className="lgl">
          {e.links.length
            ? e.links.map((l) =>
                /^https:\/\/[^\s"'<>]+$/.test(l) ? (
                  <a key={l} href={l} target="_blank" rel="noopener noreferrer">
                    {short(l)}
                  </a>
                ) : (
                  <span key={l}>{l}</span>
                ),
              )
            : "—"}
        </dd>
        {e.lane || e.bot ? (
          <>
            <dt>자동</dt>
            <dd>{e.lane ? `lane ${e.lane}` : `봇 ${e.bot}`} 기록을 따라가요</dd>
          </>
        ) : null}
      </dl>
      <div className="meta lgp">지나온 길</div>
      <ol>
        {e.path.map((p) => (
          <li key={`${p.at}${p.status}`}>
            {hm(p.at)} {label.get(p.status)} — {BY[p.by]}
            {p.note ? ` ${p.note}` : ""}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function LedgerTab({ route }: { route: Route }): ReactNode {
  const got = useJson<Ledger>("/api/v1/ledger");
  if (!got || !("data" in got)) return failed(got);
  const { statuses, entries } = got.data;
  const label = new Map(statuses);
  const counts = (
    <div className="lgc">
      {statuses.map(([s, l]) => (
        <span key={s} className={`lgs s-${s}`}>
          {l} {entries.filter((e) => e.status === s).length}
        </span>
      ))}
    </div>
  );
  if (!entries.length)
    return (
      <div className="pad">
        {counts}
        <p className="empty">아직 장부가 비어 있어요. lead가 dori ledger add 로 한 줄씩 적어요.</p>
      </div>
    );
  const today = dayOf(new Date().toISOString());
  const picked = entries.find((e) => e.id === route.item);
  const shown = picked ?? entries[0]!;
  const days = [...new Set(entries.map((e) => dayOf(e.at)))].sort().reverse();
  return (
    <div className="lgw">
      <div className="lgtop">
        <p className="lgx">재일 님 말 하나 = 한 줄. 어디로 갔고 지금 어디쯤인지.</p>
        {counts}
      </div>
      <LedgerDetail e={shown} label={label} picked={shown === picked} />
      <div>
        {days.map((day) => {
          const list = entries.filter((e) => dayOf(e.at) === day);
          const open = list.filter(isOpen).length;
          const head = (
            <>
              {day === today ? "오늘 " : ""}
              {day.slice(5).replace("-", "/")} ({WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()]})
              <span>
                {list.length}줄 · 열린 것 {open}
              </span>
            </>
          );
          const rows = list.map((e) => (
            <a
              key={e.id}
              className={e.id === picked?.id ? "lgr on" : "lgr"}
              href={pathOf("log", "ledger", e.id)}
              onClick={(ev) => {
                ev.preventDefault();
                go(pathOf("log", "ledger", e.id));
              }}
            >
              <span className="lgt">{hm(e.at)}</span>
              <span>
                <b>{e.said}</b>
                {e.result ? <span className="lgn">{e.result}</span> : null}
              </span>
              <span className="lgo">
                {e.to || "lead 직접"}
                {e.links.length ? <span className="lgn">{e.links.map(short).join(" · ")}</span> : null}
              </span>
              <span>
                <span className={`lgs s-${e.status}`}>{label.get(e.status)}</span>
              </span>
            </a>
          ));
          return day === today || open ? (
            <section key={day}>
              <h2 className="lgh">{head}</h2>
              {rows}
            </section>
          ) : (
            <details key={day} className="lgf">
              <summary className="lgh">{head}</summary>
              {rows}
            </details>
          );
        })}
      </div>
    </div>
  );
}

type Bar = { label: string; v: number; tone: "" | "hot" | "bad"; text: string };
type Machine = {
  name: string;
  up: boolean;
  seen: string;
  hw: string;
  meta: string;
  bars: Bar[];
  power: { bold: string; low: boolean; rest: string } | null;
};
type Machines = { at: number | null; stale: string | null; machines: Machine[] };

export function MachinesTab(): ReactNode {
  const got = useJson<Machines>("/api/v1/machines");
  if (!got || !("data" in got)) return failed(got);
  const { stale, machines } = got.data;
  if (!machines.length)
    return (
      <p className="muted pad">
        머신 상태가 아직 없어요. <code>dori machines collect</code> 가 DORI_HOME/state/machines.json 을 써요.
      </p>
    );
  return (
    <div className="mcd">
      {stale ? <p className="muted">{stale}</p> : null}
      <h3 className="sech">
        머신 {machines.length} · 켜짐 {machines.filter((m) => m.up).length}
      </h3>
      <div className="mcs">
        {machines.map((m) => (
          <article key={m.name} className={m.up ? "mca" : "mca off"}>
            <header>
              <b>{m.name}</b>
              <span className={m.up ? "pill ok" : "pill warn"}>{m.seen}</span>
            </header>
            {m.hw ? <p className="mch">{m.hw}</p> : null}
            <p className="mcm">{m.meta}</p>
            {m.bars.map((b) => (
              <div key={b.label} className="mcb">
                <span>{b.label}</span>
                <i
                  className={b.tone}
                  style={{ "--v": `${b.v}%` } as object}
                  role="img"
                  aria-label={`${b.label} ${b.v}%`}
                />
                <em>{b.text}</em>
              </div>
            ))}
            {m.power ? (
              <p className="mcp">
                <b className={m.power.low ? "low" : undefined}>{m.power.bold}</b> <span>· {m.power.rest}</span>
              </p>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}

type Item = {
  id: string;
  name: string;
  stage: string | null;
  state: "진행" | "대기" | "보류";
  size: string;
  next: string;
  owner: string;
  target: string;
  link: string;
};
type Timeline = {
  project: string;
  title: string;
  updatedAt: string;
  stages: string[];
  note: string;
  dropped: number;
  owners: [string, number][];
  items: Item[];
};
const TONE = { 진행: "pill run", 대기: "pill", 보류: "pill warn" } as const;
const linkOf = (l: string): ReactNode =>
  /^https?:\/\//i.test(l) ? (
    <a href={l} target="_blank" rel="noopener noreferrer">
      {l.replace(/^https?:\/\//i, "")}
    </a>
  ) : (
    l
  );

function Stages({ t, i }: { t: Timeline; i: Item }): ReactNode {
  const at = i.stage === null ? -1 : t.stages.indexOf(i.stage);
  return (
    <span className="tlc" role="img" aria-label={`단계 ${i.stage ?? "미정"}`}>
      {t.stages.map((s, k) => (
        <i key={s} className={k < at ? "done" : k === at ? "now" : ""}>
          {s}
        </i>
      ))}
    </span>
  );
}

export function TimelineTab(): ReactNode {
  const got = useJson<{ timelines: Timeline[] }>("/api/v1/timeline");
  if (!got || !("data" in got)) return failed(got);
  const ts = got.data.timelines;
  if (!ts.length)
    return <p className="muted pad">일정 자료가 없어요. DORI_HOME/timelines/&lt;프로젝트&gt;.json 을 읽어요.</p>;
  return (
    <div className="tld">
      {ts.map((t) => (
        <section key={t.project}>
          <h3 className="sech">{t.title}</h3>
          <p className="muted">
            {t.updatedAt} 기준{t.note ? ` · ${t.note}` : ""}
          </p>
          {t.owners.length ? (
            <p className="tlw">
              누구 차례:{" "}
              {t.owners.map(([o, n], k) => (
                <span key={o}>
                  {k ? " · " : ""}
                  <b>{o}</b> {n}
                </span>
              ))}
            </p>
          ) : null}
          {t.dropped ? <p className="muted">형식이 맞지 않는 항목 {t.dropped}개는 뺐어요.</p> : null}
          <div className="tlg">
            <div className="tlr tlh">
              <span>기능</span>
              <span>단계</span>
              <span>다음 할 일</span>
              <span>차례</span>
              <span>목표일</span>
            </div>
            {t.items.map((i) => (
              <div key={i.id} className="tlr">
                <span>
                  <b>{i.name}</b>
                  <span className={TONE[i.state]}>{i.state}</span>
                  {i.size ? <small>크기 {i.size}</small> : null}
                </span>
                <span>
                  <Stages t={t} i={i} />
                  {i.stage === null ? <small>단계 미정</small> : null}
                </span>
                <span>
                  {i.next}
                  {i.link ? <small>{linkOf(i.link)}</small> : null}
                </span>
                <span>
                  <span className="tlk">차례 </span>
                  {i.owner}
                </span>
                <span>
                  <span className="tlk">목표 </span>
                  {i.target || "미정"}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
