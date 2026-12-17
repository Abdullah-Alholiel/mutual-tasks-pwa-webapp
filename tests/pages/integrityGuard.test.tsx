import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Run 58 (PR #62 review finding 7): behavioural proof that
// DataIntegrityGuard.checkIntegrity refuses to touch the database when
// signed out — mocked getSessionToken + getDatabaseClient, real hook module.

vi.mock('@/lib/auth/sessionStorage', () => ({
  getSessionToken: vi.fn(() => null),
}));

const getAllTasks = vi.fn();
const getAllProjects = vi.fn();

vi.mock('@/db', () => ({
  getDatabaseClient: vi.fn(() => ({
    tasks: { getAll: getAllTasks },
    projects: { getAll: getAllProjects },
  })),
}));

import { useDataIntegrityGuard } from '@/components/DataIntegrityGuard';
import { getSessionToken } from '@/lib/auth/sessionStorage';

function renderProbe(): () => Promise<unknown> {
  let checkIntegrity!: () => Promise<unknown>;
  function Probe() {
    const h = useDataIntegrityGuard();
    checkIntegrity = h.checkIntegrity;
    return null;
  }
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <Probe />
    </QueryClientProvider>
  );
  return () => checkIntegrity();
}

describe('DataIntegrityGuard.checkIntegrity signed-out guard (run-12 MINOR)', () => {
  beforeEach(() => {
    getAllTasks.mockReset();
    getAllProjects.mockReset();
    vi.mocked(getSessionToken).mockReturnValue(null);
  });

  it('returns a healthy no-op and NEVER reads the DB when signed out', async () => {
    const checkIntegrity = renderProbe();
    const result = (await checkIntegrity()) as { isHealthy: boolean };
    expect(result.isHealthy).toBe(true);
    expect(getAllTasks).not.toHaveBeenCalled();
    expect(getAllProjects).not.toHaveBeenCalled();
  });

  it('runs the DB checks when a session token exists', async () => {
    vi.mocked(getSessionToken).mockReturnValue('tok-1');
    getAllTasks.mockResolvedValue([]);
    getAllProjects.mockResolvedValue([]);
    const checkIntegrity = renderProbe();
    await checkIntegrity();
    expect(getAllTasks).toHaveBeenCalled();
    expect(getAllProjects).toHaveBeenCalled();
  });
});
