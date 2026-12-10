/**
 * Pure client-side deterministic Solaikor v1 engine.
 * Driven by the exact 2,047-word closed bijection exported from solaikor.mjs + g2p.mjs.
 */

const VALID_ALPHABET_RE = /^[ptkvsmnrlaeiou]+$/;
const ROLE_MAP_BY_ARG_COUNT = {
  1: [{ role: "agent", wireCode: "ag" }],
  2: [
    { role: "agent", wireCode: "ag" },
    { role: "target", wireCode: "tg" },
  ],
  3: [
    { role: "agent", wireCode: "ag" },
    { role: "target", wireCode: "tg" },
    { role: "locus", wireCode: "lc" },
  ],
  4: [
    { role: "agent", wireCode: "ag" },
    { role: "target", wireCode: "tg" },
    { role: "recipient", wireCode: "rc" },
    { role: "locus", wireCode: "lc" },
  ],
};

export const EVIDENCE_COLORS = Object.freeze({
  observed: "#5CE8D4",
  inferred: "#ACC2FC",
  hypothesis: "#F8C260",
  delegated: "#B794F4",
  rejected: "#FF848E",
});

export class SolaikorEngine {
  constructor(siteData) {
    this.data = siteData;
    this.byWord = new Map();
    for (const entry of siteData.entries) {
      this.byWord.set(entry.w, entry);
    }
    this.rootsById = new Map(siteData.roots.map((r) => [r.id, r]));
    this.evidByForm = new Map(siteData.evidentials.map((e) => [e.form, e]));
  }

  checkTokenSpelling(rawToken) {
    const token = String(rawToken || "").trim().toLowerCase();
    if (!token) {
      return { ok: false, code: "E_EMPTY", token, en: "Empty token.", pt: "Token vazio." };
    }
    if (!VALID_ALPHABET_RE.test(token)) {
      const badChar = [...token].find((ch) => !/[ptkvsmnrlaeiou]/.test(ch)) || "?";
      return {
        ok: false,
        code: "E_ALPHABET",
        token,
        badChar,
        en: `Character '${badChar}' in "${rawToken}" is outside the Solaikor alphabet (consonants p,t,k,v,s,m,n,r,l + vowels a,e,i,o,u; no punctuation).`,
        pt: `Caractere '${badChar}' em "${rawToken}" está fora do alfabeto Solaikor (consoantes p,t,k,v,s,m,n,r,l + vogais a,e,i,o,u; sem pontuação).`,
      };
    }
    if (token.endsWith("aiko")) {
      return {
        ok: false,
        code: "E_FORBIDDEN_AIKO",
        token,
        en: `"${rawToken}" violates E_FORBIDDEN_AIKO: agency roots ending in -k (laik, raik) cannot take the -o suffix. Use -or, -el, -on, -en, or the bare root.`,
        pt: `"${rawToken}" viola E_FORBIDDEN_AIKO: raízes de agência terminadas em -k (laik, raik) não aceitam o sufixo -o. Use -or, -el, -on, -en ou a raiz pura.`,
      };
    }
    const entry = this.byWord.get(token);
    if (!entry) {
      const total = this.data.entries.length;
      const totalEn = total.toLocaleString("en-US");
      const totalPt = total.toLocaleString("pt-BR");
      const label = this.data.profileLabel || "Solaikor v1";
      return {
        ok: false,
        code: "E_UNKNOWN_WORD",
        token,
        en: `"${rawToken}" is not one of the ${totalEn} valid words in ${label}.`,
        pt: `"${rawToken}" não pertence aos ${totalPt} vocábulos válidos de ${label}.`,
      };
    }
    return { ok: true, entry };
  }

  parseSentence(rawInput) {
    const cleaned = String(rawInput || "").trim();
    if (!cleaned) {
      return {
        ok: false,
        code: "E_EMPTY",
        en: "Type a Solaikor clause (e.g. Val vel sen son na).",
        pt: "Digite uma cláusula em Solaikor (ex.: Val vel sen son na).",
      };
    }

    const rawTokens = cleaned.split(/\s+/);
    if (rawTokens.length < 3 || rawTokens.length > 6) {
      return {
        ok: false,
        code: "E_ARITY",
        en: `A Solaikor clause requires 3 to 6 tokens: <Verb> <Agent> [Target] [Recipient] [Locus] <Evidential>. Got ${rawTokens.length}.`,
        pt: `Uma cláusula Solaikor exige de 3 a 6 tokens: <Verbo> <Agente> [Alvo] [Destinatário] [Locus] <Evidencial>. Recebido: ${rawTokens.length}.`,
      };
    }

    const entries = [];
    for (const tok of rawTokens) {
      const check = this.checkTokenSpelling(tok);
      if (!check.ok) return check;
      entries.push(check.entry);
    }

    const verb = entries[0];
    if (verb.c !== "verbal") {
      return {
        ok: false,
        code: "E_FIRST_NOT_VERB",
        token: verb.w,
        en: `First token "${verb.w}" must be a verb (grade -a-, action), not ${verb.c} (${verb.g}).`,
        pt: `O primeiro token "${verb.w}" precisa ser um verbo (grau -a-, ação), não ${verb.c} (${verb.g}).`,
      };
    }

    const evidential = entries[entries.length - 1];
    if (evidential.k !== "evidential") {
      return {
        ok: false,
        code: "E_LAST_NOT_EVIDENTIAL",
        token: evidential.w,
        en: `Last token "${evidential.w}" must be one of the 5 evidential particles (na, se, ku, ri, no).`,
        pt: `O último token "${evidential.w}" precisa ser uma das 5 partículas evidenciais (na, se, ku, ri, no).`,
      };
    }

    const middle = entries.slice(1, -1);
    for (const arg of middle) {
      if (arg.c !== "nominal") {
        return {
          ok: false,
          code: "E_ARG_NOT_NOMINAL",
          token: arg.w,
          en: `Argument "${arg.w}" must be nominal, not ${arg.c} (${arg.k}).`,
          pt: `O argumento "${arg.w}" precisa ser nominal, não ${arg.c} (${arg.k}).`,
        };
      }
    }

    const roleDefs = ROLE_MAP_BY_ARG_COUNT[middle.length];
    const args = middle.map((entry, idx) => ({
      role: roleDefs[idx].role,
      wireCode: roleDefs[idx].wireCode,
      entry,
    }));

    const wireParts = [
      evidential.wr,
      verb.wr,
      ...args.map((a) => `${a.wireCode}=${a.entry.wr}`),
    ];

    const ipa = `/${entries.map((e) => e.ipa.replace(/^\/|\/$/g, "")).join(" ")}/`;
    const singEn = entries.map((e) => e.ep).join(" ");
    const singPt = entries.map((e) => e.pp).join(" ");
    const canonicalRoman = entries
      .map((e, idx) => (idx === 0 ? e.w[0].toUpperCase() + e.w.slice(1) : e.w))
      .join(" ");

    const literalEn = [
      `${args[0].entry.ge.split(",")[0].trim()}`,
      `${verb.ge.split(",")[0].trim()}`,
      ...args.slice(1).map((a) => `${a.role}: ${a.entry.ge.split(",")[0].trim()}`),
      `[${evidential.m}]`,
    ].join(" · ");

    const literalPt = [
      `${args[0].entry.gp.split(",")[0].trim()}`,
      `${verb.gp.split(",")[0].trim()}`,
      ...args.slice(1).map((a) => `${a.role}: ${a.entry.gp.split(",")[0].trim()}`),
      `[${evidential.m}]`,
    ].join(" · ");

    return {
      ok: true,
      canonicalRoman,
      verb,
      args,
      evidential,
      evidenceMode: evidential.m,
      evidenceColor: EVIDENCE_COLORS[evidential.m] || "#5CE8D4",
      wire: wireParts.join("|"),
      ipa,
      singEn,
      singPt,
      literalEn,
      literalPt,
      tokens: entries,
    };
  }

  parseBatch(rawText) {
    const lines = String(rawText || "").split(/\r?\n/);
    const items = [];
    let currentSection = "";
    let clauseIndex = 0;
    let validClauses = 0;
    let invalidClauses = 0;
    let totalWords = 0;

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const secMatch = trimmed.match(/^\[([^\]]+)\]$/);
      if (secMatch) {
        currentSection = secMatch[1].trim();
        continue;
      }

      clauseIndex += 1;
      const parsed = this.parseSentence(trimmed);
      if (parsed.ok) {
        validClauses += 1;
        totalWords += parsed.tokens.length;
      } else {
        invalidClauses += 1;
      }

      items.push({
        index: clauseIndex,
        lineNo: i + 1,
        section: currentSection,
        raw: trimmed,
        parsed,
      });
    }

    return {
      items,
      totalClauses: items.length,
      validClauses,
      invalidClauses,
      totalWords,
      allValid: items.length > 0 && invalidClauses === 0,
    };
  }
}

export function formatBatchMarkdown(batch, lang = "en") {
  const isPt = lang === "pt";
  const header = isPt
    ? "| # | Seção | Layer 2 (Solaikor) | Layer 1 Wire | IPA | Glosa literal |\n|---|---|---|---|---|---|"
    : "| # | Section | Layer 2 (Solaikor) | Layer 1 Wire | IPA | Literal Gloss |\n|---|---|---|---|---|---|";
  const rows = batch.items
    .filter((it) => it.parsed.ok)
    .map((it) => {
      const p = it.parsed;
      const gloss = isPt ? p.literalPt : p.literalEn;
      const wireEsc = p.wire.replace(/\|/g, "&#124;");
      return `| ${String(it.index).padStart(2, "0")} | ${it.section || "-"} | \`${p.canonicalRoman}\` | \`${wireEsc}\` | \`${p.ipa}\` | ${gloss} |`;
    });
  return [header, ...rows].join("\n");
}

const EVIDENCE_TAG_PT = Object.freeze({
  observed: "observado",
  inferred: "inferido",
  hypothesis: "hipótese",
  delegated: "delegado",
  rejected: "rejeitado",
});

export function formatBatchCuesJson(batch) {
  const validItems = batch.items.filter((it) => it.parsed.ok);
  const cues = validItems.map((it, idx) => {
    const p = it.parsed;
    const start = idx * 4;
    const end = start + 4;
    const fmt = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}.00`;
    const ptTag = EVIDENCE_TAG_PT[p.evidenceMode] || p.evidenceMode;
    const meaningPt = p.literalPt.replace(/\[[^\]]+\]$/, `[${ptTag}]`);
    return {
      cue: idx + 1,
      section: it.section || "Verse 1",
      start,
      end,
      time_range: `${fmt(start)}-${fmt(end)}`,
      vocal_mode: "SOLAIKOR",
      evidence: p.evidenceMode,
      lyric: p.canonicalRoman,
      layer2_roman: p.canonicalRoman,
      layer1_wire: p.wire,
      meaning_en: p.literalEn,
      meaning_pt: meaningPt,
      bijection_verified: true,
    };
  });
  return JSON.stringify(
    {
      track: "UNTITLED",
      artist: "Community Creator",
      license: "MIT",
      cues,
    },
    null,
    2
  );
}
