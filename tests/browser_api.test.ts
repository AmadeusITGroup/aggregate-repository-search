type Permissions = { contains: jest.Mock; request: jest.Mock };

async function loadWithPermissions(permissions: Permissions) {
  (globalThis as { chrome?: unknown }).chrome = { runtime: {}, permissions };
  let mod!: typeof import('../src/lib/browser-api');
  await jest.isolateModulesAsync(async () => {
    mod = await import('../src/lib/browser-api');
  });
  return mod.ensureHostPermission;
}

const noUserAction = () =>
  Promise.reject(new Error('may only be called from a user input handler'));

describe('ensureHostPermission', () => {
  afterEach(() => {
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  test('requests a portless pattern synchronously, within the user action (Firefox)', async () => {
    let handlingUserInput = false;
    const permissions = {
      contains: jest.fn(async () => false),
      request: jest.fn(async () => {
        if (!handlingUserInput) throw new Error('may only be called from a user input handler');
        return true;
      }),
    };
    const ensureHostPermission = await loadWithPermissions(permissions);

    handlingUserInput = true;
    const result = ensureHostPermission('http://localhost:3000/repos.json.gz');
    handlingUserInput = false;

    await expect(result).resolves.toBe(true);
    expect(permissions.request).toHaveBeenCalledWith({ origins: ['http://localhost/*'] });
  });

  test('denies a not-yet-granted host without a user action (e.g. background sync)', async () => {
    const ensureHostPermission = await loadWithPermissions({
      contains: jest.fn(async () => false),
      request: jest.fn(noUserAction),
    });

    await expect(ensureHostPermission('https://intranet.example.org/a.gz')).resolves.toBe(false);
  });

  test('allows an already-granted host without a user action', async () => {
    const ensureHostPermission = await loadWithPermissions({
      contains: jest.fn(async () => true),
      request: jest.fn(noUserAction),
    });

    await expect(ensureHostPermission('https://example.com/a.gz')).resolves.toBe(true);
  });
});
