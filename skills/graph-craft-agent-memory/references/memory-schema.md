# Memory schema reference

## Node types and props

| Type | Props | Example |
|---|---|---|
| `User` | `name`, `alias`, `timezone`, `locale` | `name: "Sam"` |
| `Preference` | `text`, `category`, `strength`, `confidence` | `prefers concise answers` |
| `Fact` | `text`, `domain`, `confidence`, `source` | `uses pnpm in this repo` |
| `Decision` | `title`, `rationale`, `date`, `status` | `MCP choke point` |
| `Task` | `title`, `status`, `startedAt`, `finishedAt`, `outcome` | `migrate tokens` |
| `Session` | `agent`, `model`, `startedAt`, `endedAt`, `summary` | `claude-code 2026-11-15` |
| `Project` | `name`, `kind`, `path`, `status` | `graph-craft` |
| `Source` | `kind`, `ref`, `title`, `at` | `user statement` |
| `Question` | `text`, `status`, `askedAt`, `answer` | `which DB?` |
| `Insight` | `text`, `confidence`, `evidence`, `status` | `prefers tree layouts` |
| `Constraint` | `text`, `kind`, `severity`, `expiresAt` | `no external uploads` |

## Relationships

| Relationship | From → To | Meaning |
|---|---|---|
| `PREFERS` | User → Preference | The user prefers this. |
| `REMEMBERS` | User/Project → Fact/Insight | Memory association. |
| `ABOUT` | Fact/Decision/Task → Project/User | Subject. |
| `DECIDED` | User/Project → Decision | Who/where decided. |
| `WORKED_ON` | Session/Task → Project | Work association. |
| `MENTIONED` | Session/Question → Fact/Preference | Context. |
| `SOURCE` | Fact/Preference/Decision → Source | Provenance. |
| `SUPERSEDES` | New memory → old memory | Replacement. |
| `CONTRADICTS` | Memory → Memory | Conflict to resolve. |
| `DEPENDS_ON` | Preference/Fact → Constraint/Preference | Constraint relation. |
| `ASKED` / `ANSWERED` | User → Question / Question → Fact | Q&A provenance. |
| `OWNED_BY` | Memory/Project → User/Agent | Ownership. |
| `RELATES_TO` | Any → Any | Loose association. |

## Example memory subgraph

```json
[
  {"id":"user","type":"User","props":{"name":"Sam","timezone":"Europe/Rome"}},
  {"id":"pref-concise","type":"Preference","props":{"text":"prefers concise answers","category":"communication","confidence":0.9,"sensitivity":"private"}},
  {"id":"pref-dark","type":"Preference","props":{"text":"prefers dark mode","category":"ui","confidence":1,"sensitivity":"public"}},
  {"id":"fact-pnpm","type":"Fact","props":{"text":"uses pnpm in graph-craft","domain":"tooling","confidence":0.95}},
  {"id":"proj","type":"Project","props":{"name":"graph-craft","kind":"repo"}},
  {"id":"src","type":"Source","props":{"kind":"user","at":"2026-11-15"}}
]
```

Edges:

```json
[
  {"source":"user","target":"pref-concise","pred":"PREFERS"},
  {"source":"user","target":"pref-dark","pred":"PREFERS"},
  {"source":"user","target":"fact-pnpm","pred":"REMEMBERS"},
  {"source":"fact-pnpm","target":"proj","pred":"ABOUT"},
  {"source":"fact-pnpm","target":"src","pred":"SOURCE"}
]
```

## Confidence and sensitivity

- `confidence`: 1.0 = user explicitly stated; 0.8 = verified from a source;
  0.5 = inferred; <0.4 = speculative insight (ask before relying).
- `sensitivity`: `public` (safe to mention), `internal` (project/team),
  `private` (personal; summarize only), `secret` (never store; redact).
- `scope`: `global` (across projects), `project`, `session`.

## Naming

- One atomic statement per node; don't store transcripts.
- Use short labels; put detail in `text`/`summary`.
- Link to a `Source` for every non-obvious fact.
- For preferences, include `category` (communication, tooling, UI, workflow,
  schedule, accessibility, constraints).
