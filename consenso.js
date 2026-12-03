// Motor de consenso de PlanListo.
// No toca la pantalla ni internet: solo recibe los votos y calcula.
//
// Cada persona le pone un nivel a cada opción:
//   pref = ❤️ Prefiero / Ideal      (+3 puntos)
//   si   = ✅ Puedo / Me sirve        (+2 puntos)
//   tal  = 🟡 Podría / Me queda incómodo (+1 punto)
//   no   = 🚫 No puedo / No voy      (0 puntos y cuenta como "no puede")

// Los botones de voto son tres. El nivel 'tal' (🟡) ya no se ofrece, pero los votos viejos se siguen sumando como 1 punto.
export const ORDER = ['pref', 'si', 'no'];

export const LEVELS = {
  cuando:      { pref: '❤️ Prefiero', si: '✅ Puedo',    tal: '🟡 Podría',            no: '🚫 No puedo' },
  donde:       { pref: '❤️ Ideal',    si: '✅ Me sirve', tal: '🟡 Si no hay otra',    no: '🚫 No quiero' },
  zona:        { pref: '❤️ Ideal',    si: '✅ Me sirve', tal: '🟡 Me queda incómodo', no: '🚫 No voy hasta ahí' },
  presupuesto: { pref: '❤️ Ideal',    si: '✅ Me sirve', tal: '🟡 Me cuesta',         no: '🚫 No me da' },
  lugar:       { pref: '❤️ Ideal',    si: '✅ Me sirve', tal: '🟡 Si no hay otra',    no: '🚫 No quiero' }
};

export const POINTS = { pref: 3, si: 2, tal: 1, no: 0 };

// P = un plan con esta forma:
// { people:[nombres], rule:{mode,required}, cuando:{options,votes,round}, donde:{...}, ... }
// y votes = { nombre: { idOpcion: 'pref' | 'si' | 'tal' | 'no' } }

export function ruleOf(P) {
  return P.rule || { mode: 'mayoria', required: [] };
}

export function ruleText(P) {
  const r = ruleOf(P);
  if (r.mode === 'umbral') return 'tiene que poder el 80 % del grupo';
  if (r.mode === 'imprescindibles' && r.required && r.required.length) {
    return 'tienen que poder ' + r.required.join(', ') + ' sí o sí';
  }
  return 'mayoría simple';
}

export function tallyStage(P, k) {
  return P[k].options.map(function (o) {
    const c = { pref: 0, si: 0, tal: 0, no: 0 };
    P.people.forEach(function (p) {
      const v = (P[k].votes[p] || {})[o.id];
      if (v && c[v] !== undefined) c[v]++;
    });
    return {
      o: o,
      pref: c.pref, si: c.si, tal: c.tal, no: c.no,
      can: c.pref + c.si,                       // cuántas personas pueden
      score: c.pref * 3 + c.si * 2 + c.tal      // puntos
    };
  });
}

// ¿a es mejor que b? Primero puntos, después cuántos pueden, después menos "no".
export function better(a, b) {
  if (a.score !== b.score) return a.score > b.score;
  if (a.can !== b.can) return a.can > b.can;
  return a.no < b.no;
}
export function sameRank(a, b) {
  return a.score === b.score && a.can === b.can && a.no === b.no;
}

// Calcula las opciones que cumplen la regla, la mejor, y si hay empate.
export function evalStage(P, k) {
  const N = P.people.length;
  const r = ruleOf(P);
  const t = tallyStage(P, k).map(function (x) {
    let ok = x.score > 0;
    if (k === 'cuando') {
      if (r.mode === 'umbral') {
        ok = N > 0 && x.can / N >= 0.8;
      } else if (r.mode === 'imprescindibles' && r.required && r.required.length) {
        ok = r.required.every(function (n) {
          const v = (P.cuando.votes[n] || {})[x.o.id];
          return v === 'pref' || v === 'si';
        });
      }
    }
    x.ok = ok;
    return x;
  });
  const okList = t.filter(function (x) { return x.ok; });
  let top = null;
  okList.forEach(function (x) { if (!top || better(x, top)) top = x; });
  const tied = top ? okList.filter(function (x) { return sameRank(x, top); }) : [];
  const anyVote = t.some(function (x) { return x.pref + x.si + x.tal + x.no > 0; });
  return { tally: t, tied: tied, anyVote: anyVote };
}

export function bestOf(P, k) {
  const e = evalStage(P, k);
  return e.tied.length === 1 ? e.tied[0] : null;
}
export function tiedOf(P, k) {
  const e = evalStage(P, k);
  return e.tied.length > 1 ? e.tied : [];
}

// Para el modo "Resolvamos esto": la mejor opción posible aunque haya empate o falten votos.
export function pickFor(P, k) {
  const e = evalStage(P, k);
  let cand = e.tally.filter(function (x) { return x.ok; });
  if (!cand.length) cand = e.tally.filter(function (x) { return x.score > 0; });
  let best = null;
  cand.forEach(function (x) { if (!best || better(x, best)) best = x; });
  if (best) return { item: best, voted: true };
  const first = P[k].options[0];
  return { item: first ? { o: first, pref: 0, si: 0, tal: 0, no: 0, can: 0, score: 0 } : null, voted: false };
}

export function votedCount(P, k) {
  return P.people.filter(function (p) {
    const v = P[k].votes[p];
    return v && Object.keys(v).length > 0;
  }).length;
}

// Porcentaje de consenso: puntos obtenidos sobre el máximo posible (todos ❤️).
export function consensusPct(P, x) {
  const N = P.people.length;
  return N ? Math.round((x.score / (3 * N)) * 100) : 0;
}

// "Time to plan": cuánto tardó el grupo desde que se creó el plan hasta que se cerró.
export function durationText(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return min + (min === 1 ? ' minuto' : ' minutos');
  const hrs = Math.floor(min / 60);
  if (hrs < 24) {
    const m = min % 60;
    return hrs + (hrs === 1 ? ' hora' : ' horas') + (m ? ' y ' + m + ' min' : '');
  }
  const days = Math.floor(hrs / 24);
  const h = hrs % 24;
  return days + (days === 1 ? ' día' : ' días') + (h ? ' y ' + h + ' h' : '');
}

// ---------- Votación "todo seguido": la mejor combinación de todas las respuestas ----------
// Cada combinación es: una fecha + un tipo de lugar + una zona + un presupuesto
// (+ un restaurante de esa zona, si el plan no es en una casa).
// Se ordenan así:
//   1) cuántas personas PUEDEN, es decir, no pusieron 🚫 en ninguna parte de la combinación;
//   2) los puntos totales (❤️ 3, ✅ 2, 🟡 1, 🚫 0);
//   3) cuántos ❤️ juntó;
//   4) si sigue el empate, gana la que está primera en la lista de opciones.
// Una opción que alguien no votó suma 0 puntos pero NO cuenta como 🚫.
// 'cant' es la lista de nombres de quienes pusieron 🚫 en alguna parte de la combinación (los que no pueden ir).
export const ALL = ['cuando', 'donde', 'zona', 'presupuesto', 'lugar'];

export function rankCombos(P, limit) {
  limit = limit || 3;
  const has = function (k, p) { return P[k] && P[k].votes[p] && Object.keys(P[k].votes[p]).length > 0; };
  const voters = P.people.filter(function (p) { return ALL.some(function (k) { return has(k, p); }); });
  if (!voters.length) return [];
  const pts = { pref: 3, si: 2, tal: 1, no: 0 };
  const prep = {};
  ALL.forEach(function (k) {
    prep[k] = ((P[k] && P[k].options) || []).map(function (o) {
      return { o: o, lv: voters.map(function (p) { return (P[k].votes[p] || {})[o.id]; }) };
    });
  });
  // Una pregunta sin opciones (por ejemplo, el presupuesto que nadie tocó) no se vota: no suma ni resta.
  ['cuando', 'donde', 'zona', 'presupuesto'].forEach(function (k) { if (!prep[k].length) prep[k] = [null]; });
  const isCasa = function (o) { return /^casa$/i.test(o.label || ''); };
  const list = [];
  let order = 0;
  prep.cuando.forEach(function (c) {
    prep.donde.forEach(function (d) {
      prep.zona.forEach(function (z) {
        prep.presupuesto.forEach(function (b) {
          let venues = [null];
          if (!d || !isCasa(d.o)) {
            const m = z ? prep.lugar.filter(function (l) { return l.o.zona === z.o.label; }) : [];
            if (m.length) venues = m;
          }
          venues.forEach(function (l) {
            const parts = [c, d, z, b, l].filter(Boolean);
            let can = 0, score = 0, prefs = 0;
            const cant = [];
            for (let i = 0; i < voters.length; i++) {
              let no = false;
              for (let j = 0; j < parts.length; j++) {
                const v = parts[j].lv[i];
                if (v === 'no') no = true;
                if (v) { score += pts[v] || 0; if (v === 'pref') prefs++; }
              }
              if (!no) can++; else cant.push(voters[i]);
            }
            list.push({
              order: order++, can: can, cant: cant, score: score, prefs: prefs, voters: voters.length,
              pct: Math.round((score / (3 * voters.length * parts.length)) * 100),
              ids: { cuando: c ? c.o.id : null, donde: d ? d.o.id : null, zona: z ? z.o.id : null, presupuesto: b ? b.o.id : null, lugar: l ? l.o.id : null }
            });
          });
        });
      });
    });
  });
  list.sort(function (a, b) {
    return (b.can - a.can) || (b.score - a.score) || (b.prefs - a.prefs) || (a.order - b.order);
  });
  return list.slice(0, limit);
}
