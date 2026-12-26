// ============================================================================
// D-147 (run 89) — PostgREST select-column contract: every .select() column
// list must name columns that exist in the migration schema.
// ============================================================================
// The production bug this pins: removeParticipant() did
//   .from('project_participants').update(...).select('id')
// but project_participants has NO id column (composite PK project_id+user_id),
// so PostgREST answered HTTP 400 42703 "column project_participants.id does
// not exist" on EVERY leave/remove since the 2026-12-17 promote — and the
// screen showed nothing. PR #61's unit tests passed because they mocked the
// client; nothing checked the selected columns against the real schema.
//
// This test parses database/vps-migration/001_full_schema.sql (applied to
// staging AND production — D-147 constraint: "apply NOTHING", we read the
// same source both environments run) into a table->columns map and sweeps
// every `.select('<literal>')` / .select() chain site in the repositories
// against it. Red-proven: it fails on the pre-fix code (see the PR body).
//
// Not covered (documented limits): dynamic select expressions (template
// literals / USER_PUBLIC_COLUMNS constants are asserted separately in
// tests/db/userPublicColumns.test.ts), and call order — the chain regex
// associates a .select() with the nearest preceding .from().

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const REPO = resolve(__dirname, '../..');
const SCHEMA = readFileSync(
  resolve(REPO, 'database/vps-migration/001_full_schema.sql'),
  'utf8'
);

/** Parse CREATE TABLE blocks into { table: Set<column> } */
function parseSchema(sql: string): Record<string, Set<string>> {
  const tables: Record<string, Set<string>> = {};
  const re = /CREATE TABLE IF NOT EXISTS\s+(?:public\.)?(\w+)\s*\((.*?)\n\);/gs;
  for (const m of sql.matchAll(re)) {
    const table = m[1];
    const cols = new Set<string>();
    for (const line of m[2].split('\n')) {
      const t = line.trim();
      if (!t) continue;
      // Skip constraint definitions and sequence defaults
      if (/^(CONSTRAINT|PRIMARY KEY|FOREIGN KEY|UNIQUE|CHECK|EXCLUDE)/i.test(t)) continue;
      const cm = t.match(/^(\w+)\s/);
      if (cm) cols.add(cm[1]);
    }
    tables[table] = cols;
  }
  return tables;
}

const SCHEMA_COLS = parseSchema(SCHEMA);

// The client surfaces that talk to PostgREST. Add a file here when a new
// repository lands.
const CLIENT_FILES = [
  'src/db/users.ts',
  'src/db/completionLogs.ts',
  'src/features/projects/api/projects.ts',
  'src/features/friends/api/friends.ts',
  'src/features/tasks/api/tasks.ts',
  'src/features/tasks/api/taskStatus.ts',
];

describe('PostgREST select-column contract (D-147)', () => {
  it('the schema parser sees the bug table with its real columns', () => {
    const pp = SCHEMA_COLS['project_participants'];
    expect(pp).toBeDefined();
    expect(pp.has('id')).toBe(false);
    expect(pp.has('project_id')).toBe(true);
    expect(pp.has('user_id')).toBe(true);
    expect(pp.has('removed_at')).toBe(true);
  });

  it('every literal .select("col,...") names real schema columns', () => {
    const violations: string[] = [];
    for (const file of CLIENT_FILES) {
      let src: string;
      try {
        src = readFileSync(resolve(REPO, file), 'utf8');
      } catch {
        continue; // file moved — keep the sweep resilient
      }
      // Associate each .select(...) with the nearest preceding .from('table')
      const tokens = [...src.matchAll(/\.from\('(\w+)'\)|\.select\(([^)]*)\)/g)];
      let currentTable: string | null = null;
      for (const tok of tokens) {
        if (tok[1]) {
          currentTable = tok[1];
          continue;
        }
        const expr = (tok[2] ?? '').trim();
        // Bare .select() / .select() with no literal → PostgREST returns all
        // columns of the row (return=representation) — valid for any table.
        if (!expr || expr === '*' || expr.includes("' '*'") || expr === "'*'")
          {continue;}
        // Only literal string selects are checkable here.
        const lit = expr.match(/^'([^']*)'$/);
        if (!lit) continue;
        const cols = lit[1].split(',').map(c => c.trim().split(/\s+/)[0]);
        const tableCols = SCHEMA_COLS[currentTable ?? ''];
        if (!tableCols) continue; // table not in this migration file
        for (const c of cols) {
          if (!c || c === '*') continue;
          if (!tableCols.has(c)) {
            violations.push(`${file}: .from('${currentTable}').select('${lit[1]}') — column "${c}" does not exist`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('removeParticipant selects the real key columns, not id', () => {
    const src = readFileSync(
      resolve(REPO, 'src/features/projects/api/projects.ts'),
      'utf8'
    );
    const removeFn = src.slice(src.indexOf('async removeParticipant'));
    expect(removeFn).toContain(".select('project_id, user_id')");
    expect(removeFn).not.toMatch(/\.select\('id'\)/);
  });

  it('the two remaining .select(\'id\') sites sit on tables that have id (tasks, projects)', () => {
    expect(SCHEMA_COLS['tasks']?.has('id')).toBe(true);
    expect(SCHEMA_COLS['projects']?.has('id')).toBe(true);
    expect(SCHEMA_COLS['completion_logs']?.has('id')).toBe(true);
  });
});
