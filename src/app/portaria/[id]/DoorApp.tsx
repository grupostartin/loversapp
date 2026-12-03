"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CheckInAction, CheckInOutcome } from "@/lib/checkin";
import type { DoorManifest, DoorProduct, DoorTicket } from "@/lib/door";
import { doorKeys, forgetEvent } from "@/lib/door-storage";
import { dateTime, money } from "@/lib/format";
import { listAmountDue, searchableName } from "@/lib/rules";
import { Products } from "./Products";
import { Scanner } from "./Scanner";
import { sha256 } from "./sha256";
import { TicketSearch } from "./TicketSearch";

type Result = Omit<CheckInOutcome, "clientId"> & { offline?: boolean };

/** Onde cada tipo de leitura é marcado nos dados baixados. */
function markManifest(manifest: DoorManifest, kind: CheckInAction["kind"], id: string | undefined, at: string): DoorManifest {
  if (kind === "PRODUCT") {
    return { ...manifest, products: manifest.products?.map((p) => (p.id === id ? { ...p, deliveredAt: p.deliveredAt ?? at } : p)) };
  }
  const mark = <T extends { id: string; checkedInAt: string | null }>(items: T[]) =>
    items.map((item) => (item.id === id ? { ...item, checkedInAt: item.checkedInAt ?? at } : item));
  return kind === "TICKET" ? { ...manifest, tickets: mark(manifest.tickets) } : { ...manifest, guests: mark(manifest.guests) };
}
type Problem = { at: string; name: string; message: string };

const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

function deviceName() {
  let name = localStorage.getItem("la_door_device");
  if (!name) {
    name = `Aparelho ${Math.floor(1000 + Math.random() * 9000)}`;
    localStorage.setItem("la_door_device", name);
  }
  return name;
}

function signal(ok: boolean) {
  navigator.vibrate?.(ok ? 120 : [200, 100, 200]);
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    tone.frequency.value = ok ? 880 : 220;
    tone.connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + (ok ? 0.15 : 0.5));
    tone.onended = () => void audio.close();
  } catch {}
}

export function DoorApp({ eventId, title, isAdmin = false }: { eventId: string; title: string; isAdmin?: boolean }) {
  const keys = useRef(doorKeys(eventId)).current;
  const [manifest, setManifest] = useState<DoorManifest | null>(null);
  const [pending, setPending] = useState(0);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [connected, setConnected] = useState(true);
  const [warning, setWarning] = useState("");
  const [tab, setTab] = useState<"qr" | "busca" | "lista">("qr");
  const [camera, setCamera] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({}); // aviso por produto entregue
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("Dinheiro");
  const syncing = useRef(false);
  const busy = useRef(false);
  const banner = useRef<HTMLDivElement>(null);

  // Quem libera pela busca ou pela lista está rolado para baixo.
  useEffect(() => {
    banner.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result]);

  const save = useCallback(
    (next: DoorManifest) => {
      setManifest(next);
      try {
        write(keys.manifest, next);
      } catch {
        setWarning("Sem espaço no aparelho para guardar os dados offline.");
      }
    },
    [keys],
  );

  /** Marca a entrada na cópia local dos dados. */
  const markLocal = useCallback(
    (kind: CheckInAction["kind"], id: string, at: string) => {
      const current = read<DoorManifest | null>(keys.manifest, null);
      if (current) save(markManifest(current, kind, id, at));
    },
    [keys, save],
  );

  /** O servidor não reconhece mais a conta: os dados baixados saem do aparelho; a fila de leituras fica. */
  const lock = useCallback(() => {
    forgetEvent(eventId);
    setManifest(null);
    setProblems([]);
    setWarning("Sua sessão expirou. Entre novamente para baixar os dados. As leituras feitas continuam guardadas.");
  }, [eventId]);

  const send = useCallback(
    async (actions: CheckInAction[], timeout: number): Promise<CheckInOutcome[]> => {
      const response = await fetch(`/api/portaria/${eventId}/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device: deviceName(), actions }),
        signal: AbortSignal.timeout(timeout),
      });
      if (response.status === 401) lock();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()).results;
    },
    [eventId, lock],
  );

  /** Envia o que foi lido offline e baixa os dados atualizados. */
  const sync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    try {
      let queue = read<(CheckInAction & { label: string })[]>(keys.queue, []);
      while (queue.length > 0) {
        const batch = queue.slice(0, 100);
        const results = await send(batch.map(({ label: _label, ...action }) => action), 20_000);
        const conflicts = results
          .filter((r) => r.result !== "OK")
          .map((r) => ({
            at: batch.find((a) => a.clientId === r.clientId)!.scannedAt,
            name: batch.find((a) => a.clientId === r.clientId)!.label,
            message: r.message,
          }));
        if (conflicts.length) {
          const all = [...conflicts, ...read<Problem[]>(keys.problems, [])];
          write(keys.problems, all);
          setProblems(all);
        }
        // Relê a fila: novas leituras podem ter entrado durante o envio.
        const done = new Set(batch.map((a) => a.clientId));
        queue = read<(CheckInAction & { label: string })[]>(keys.queue, []).filter((a) => !done.has(a.clientId));
        write(keys.queue, queue);
        setPending(queue.length);
      }
      const response = await fetch(`/api/portaria/${eventId}/manifest`, {
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 401) lock();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      // Leituras ainda na fila continuam valendo sobre os dados do servidor.
      const fresh = read<CheckInAction[]>(keys.queue, []).reduce(
        (data, action) => markManifest(data, action.kind, action.targetId, action.scannedAt),
        (await response.json()) as DoorManifest,
      );
      save(fresh);
      setConnected(true);
      setWarning("");
    } catch {
      setConnected(false);
    } finally {
      syncing.current = false;
    }
  }, [eventId, keys, lock, save, send]);

  useEffect(() => {
    setManifest(read<DoorManifest | null>(keys.manifest, null));
    setPending(read<unknown[]>(keys.queue, []).length);
    setProblems(read<Problem[]>(keys.problems, []));
    void sync();
    const timer = setInterval(() => void sync(), 15_000);
    const online = () => void sync();
    const offline = () => setConnected(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").then(async () => {
        const registration = await navigator.serviceWorker.ready;
        const assets = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((url) => url.includes("/_next/static/"));
        registration.active?.postMessage({ type: "cache", urls: [location.href, ...assets] });
      });
    }
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [keys, sync]);

  /** Valida no servidor; sem conexão, valida na cópia local e guarda para enviar depois. */
  const register = useCallback(
    async (kind: CheckInAction["kind"], input: { qr?: string; targetId?: string; manual?: boolean }) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const data = read<DoorManifest | null>(keys.manifest, null);
        const scannedAt = new Date().toISOString();
        const hash = input.qr ? await sha256(input.qr) : "";
        const ticket =
          kind === "TICKET"
            ? data?.tickets.find((t) => (input.qr ? t.hash === hash : t.id === input.targetId))
            : undefined;
        const guest = kind === "LIST" ? data?.guests.find((g) => g.id === input.targetId) : undefined;
        const targetId = ticket?.id ?? guest?.id;
        const action: CheckInAction = {
          clientId: crypto.randomUUID(),
          kind,
          qr: input.qr?.slice(0, 200),
          targetId,
          scannedAt,
          method,
          manual: input.manual,
        };
        let outcome: Result;
        try {
          if (!navigator.onLine) throw new Error("offline");
          const [server] = await send([action], 3500);
          outcome = server;
          setConnected(true);
          if (targetId && server.result !== "INVALID") markLocal(kind, targetId, scannedAt);
        } catch {
          setConnected(false);
          const found = ticket ?? guest;
          if (!found) {
            outcome = {
              result: "INVALID",
              message: "Não encontrado nos dados baixados. Se foi comprado agora há pouco, confira com internet.",
            };
          } else if (ticket?.cancelled) {
            outcome = { result: "INVALID", name: found.name, message: "Ingresso cancelado." };
          } else if (found.checkedInAt) {
            outcome = { result: "DUPLICATE", name: found.name, detail: ticket?.detail, message: `Já entrou em ${dateTime(found.checkedInAt)}.` };
          } else {
            const due =
              kind === "LIST" && data
                ? listAmountDue(
                    { ...data.rules, listFreeUntil: data.rules.listFreeUntil ? new Date(data.rules.listFreeUntil) : null },
                    new Date(scannedAt),
                  )
                : 0;
            const queue = read<unknown[]>(keys.queue, []);
            queue.push({ ...action, qr: undefined, label: found.name });
            write(keys.queue, queue);
            setPending(queue.length);
            markLocal(kind, found.id, scannedAt);
            outcome = {
              result: "OK",
              name: found.name,
              detail: ticket?.detail,
              message: due > 0
                ? `Entrada liberada. Cobrar ${money(due)}.`
                : input.manual
                  ? "Entrada liberada sem QR Code, com documento conferido."
                  : "Entrada liberada.",
            };
          }
          outcome.offline = true;
        }
        // Sem conexão, os produtos da pessoa saem dos dados baixados.
        if (outcome.offline && ticket?.group && !ticket.cancelled) {
          outcome.products = data?.products?.filter((p) => p.group === ticket.group);
        }
        setNotes({});
        setResult(outcome);
        signal(outcome.result === "OK");
      } finally {
        busy.current = false;
      }
    },
    [keys, markLocal, method, send],
  );

  /** Entrega de produto: como a leitura, vale offline e é enviada depois. Não troca o aviso da entrada. */
  const deliver = useCallback(
    async (item: DoorProduct) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const scannedAt = new Date().toISOString();
        const action: CheckInAction = { clientId: crypto.randomUUID(), kind: "PRODUCT", targetId: item.id, scannedAt };
        let note = "Entregue agora.";
        let done = true;
        try {
          if (!navigator.onLine) throw new Error("offline");
          const [server] = await send([action], 3500);
          setConnected(true);
          if (server.result !== "OK") note = server.message;
          done = server.result !== "INVALID";
        } catch {
          setConnected(false);
          const local = read<DoorManifest | null>(keys.manifest, null)?.products?.find((p) => p.id === item.id);
          if (local?.deliveredAt) note = `Já entregue em ${dateTime(local.deliveredAt)}.`;
          else {
            const queue = read<unknown[]>(keys.queue, []);
            queue.push({ ...action, label: `${item.quantity}x ${item.name}` });
            write(keys.queue, queue);
            setPending(queue.length);
            note = "Entregue agora (conferido offline).";
          }
        }
        if (done) markLocal("PRODUCT", item.id, scannedAt);
        setNotes((now) => ({ ...now, [item.id]: note }));
        if (done) {
          setResult((now) =>
            now && { ...now, products: now.products?.map((p) => (p.id === item.id ? { ...p, deliveredAt: p.deliveredAt ?? scannedAt } : p)) },
          );
        }
        signal(done && note.startsWith("Entregue agora"));
      } finally {
        busy.current = false;
      }
    },
    [keys, markLocal, send],
  );

  const readQr = useCallback((content: string) => void register("TICKET", { qr: content }), [register]);
  const release = (ticket: DoorTicket) => void register("TICKET", { targetId: ticket.id, manual: true });

  const rules = manifest?.rules;
  const dueNow = rules
    ? listAmountDue({ ...rules, listFreeUntil: rules.listFreeUntil ? new Date(rules.listFreeUntil) : null }, new Date())
    : 0;
  const valid = manifest?.tickets.filter((t) => !t.cancelled) ?? [];
  const term = searchableName(search);
  const guests = manifest?.guests.filter((g) => searchableName(g.name).includes(term)) ?? [];
  const products = manifest?.products ?? [];
  const units = (list: DoorProduct[]) => list.reduce((total, item) => total + item.quantity, 0);

  return (
    <div className="container medium">
      {/* Links comuns: a navegação completa mantém o funcionamento offline da portaria. */}
      <nav className="row door-back" aria-label="Voltar">
        <a className="btn secondary back-link" href="/portaria">← Eventos da portaria</a>
        {isAdmin && <a className="btn secondary back-link" href="/admin">Painel admin</a>}
      </nav>
      <div className="row between">
        <h1>{title}</h1>
        <span className={`badge ${connected ? "ok" : "warn"}`}>{connected ? "Online" : "Offline"}</span>
      </div>
      <p className="muted small-text">
        {manifest
          ? `Ingressos: ${valid.filter((t) => t.checkedInAt).length}/${valid.length} · Lista: ${manifest.guests.filter((g) => g.checkedInAt).length}/${manifest.guests.length}${
              products.length ? ` · Produtos entregues: ${units(products.filter((p) => p.deliveredAt))}/${units(products)}` : ""
            } · Dados de ${dateTime(manifest.generatedAt)}`
          : "Baixando dados do evento..."}
        {pending > 0 && ` · ${pending} leitura(s) aguardando envio`}
      </p>
      <button className="btn secondary small" onClick={() => void sync()}>Sincronizar agora</button>
      {warning && (
        <p className="alert error">
          {warning} {warning.startsWith("Sua sessão") && <a href={`/entrar?next=/portaria/${eventId}`}><u>Entrar de novo</u></a>}
        </p>
      )}
      {!connected && (
        <p className="alert warn">
          Sem conexão: a leitura continua. Neste modo, um aparelho não sabe o que os outros já leram.
        </p>
      )}

      <nav className="tabs even" style={{ marginTop: 14 }}>
        <a href="#qr" className={tab === "qr" ? "active" : ""} onClick={(e) => { e.preventDefault(); setTab("qr"); }}>QR Code</a>
        <a href="#busca" className={tab === "busca" ? "active" : ""} onClick={(e) => { e.preventDefault(); setTab("busca"); setCamera(false); }}>Sem QR Code</a>
        <a href="#lista" className={tab === "lista" ? "active" : ""} onClick={(e) => { e.preventDefault(); setTab("lista"); setCamera(false); }}>Lista</a>
      </nav>

      {result && (
        <div ref={banner} className={`door-result ${result.result}`} role="status">
          <strong>{result.result === "OK" ? "LIBERADO" : result.result === "DUPLICATE" ? "JÁ UTILIZADO" : "NEGADO"}</strong>
          {result.name && <div style={{ fontSize: "1.2rem" }}>{result.name}</div>}
          {result.detail && <div style={{ whiteSpace: "pre-line" }}>{result.detail}</div>}
          <div>{result.message}</div>
          {result.offline && <div className="small-text">(conferido offline)</div>}
          <button className="btn secondary small" style={{ marginTop: 10 }} onClick={() => setResult(null)}>OK</button>
        </div>
      )}
      {result?.products && result.products.length > 0 && (
        <section className="card">
          <h2>Produtos desta pessoa</h2>
          {result.result === "DUPLICATE" && (
            <p className="alert warn">Este ingresso já tinha entrado: confira o documento antes de entregar.</p>
          )}
          <Products items={result.products} notes={notes} onDeliver={(item) => void deliver(item)} />
        </section>
      )}

      {tab === "qr" && (
        <section>
          {camera ? <Scanner onRead={readQr} /> : null}
          <button className="btn block" style={{ marginTop: 10 }} onClick={() => setCamera(!camera)}>
            {camera ? "Fechar câmera" : "Abrir câmera"}
          </button>
          <form
            className="row end"
            style={{ marginTop: 16 }}
            onSubmit={(event) => {
              event.preventDefault();
              const input = event.currentTarget.elements.namedItem("code") as HTMLInputElement;
              if (input.value.trim()) readQr(input.value.trim());
              input.value = "";
            }}
          >
            <label style={{ flex: 1 }}>Código (leitor externo ou digitado)<input name="code" autoComplete="off" /></label>
            <button className="btn secondary">Validar</button>
          </form>
        </section>
      )}

      {tab === "busca" && (
        <TicketSearch
          eventId={eventId}
          tickets={manifest?.tickets ?? null}
          products={products}
          notes={notes}
          onConfirm={release}
          onDeliver={(item, person) => {
            if (window.confirm(`Conferiu o documento com foto de ${person}? Entregar ${item.quantity}x ${item.name}?`)) void deliver(item);
          }}
        />
      )}

      {tab === "lista" && (
        <section>
          <p className={`alert ${dueNow > 0 ? "warn" : "success"}`}>
            {dueNow > 0 ? `Horário limite encerrado: cobrar ${money(dueNow)} por pessoa.` : "Lista com entrada grátis agora."}
            {rules?.listFreeUntil && ` Limite: ${dateTime(rules.listFreeUntil)}.`}
          </p>
          <div className="form-grid" style={{ margin: "12px 0" }}>
            <label>Buscar nome<input value={search} onChange={(e) => setSearch(e.target.value)} /></label>
            {dueNow > 0 && (
              <label>
                Forma de pagamento
                <select value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option>Dinheiro</option><option>Pix</option><option>Cartão</option>
                </select>
              </label>
            )}
          </div>
          <ul className="door-list">
            {guests.slice(0, 100).map((guest) => (
              <li key={guest.id}>
                <span>
                  <strong>{guest.name}</strong>
                  <br />
                  <span className="muted small-text">{guest.promoter}</span>
                </span>
                {guest.checkedInAt ? (
                  <span className="badge ok">Já entrou</span>
                ) : (
                  <button
                    className="btn small"
                    onClick={() => {
                      const question = dueNow > 0 ? `Recebeu ${money(dueNow)} (${method}) de ${guest.name}?` : `Liberar ${guest.name}?`;
                      if (window.confirm(question)) void register("LIST", { targetId: guest.id });
                    }}
                  >
                    {dueNow > 0 ? `Cobrar ${money(dueNow)}` : "Liberar"}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {guests.length > 100 && <p className="muted small-text">Digite para refinar a busca.</p>}
          {manifest && guests.length === 0 && <p className="muted">Nenhum nome encontrado.</p>}
        </section>
      )}

      {problems.length > 0 && (
        <section className="card" style={{ marginTop: 20 }}>
          <h2>Conflitos da sincronização</h2>
          <p className="muted small-text">Liberados offline que o servidor recusou. Avise o responsável.</p>
          {problems.map((problem, index) => (
            <p key={index} className="small-text">
              <strong>{problem.name}</strong> ({dateTime(problem.at)}): {problem.message}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
