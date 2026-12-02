import { findSevenZip, findTool, run } from './processRunner';

type ToolInstallKey = 'sevenZip' | 'rar' | 'unrar' | 'zstd' | 'brotli' | 'lz4';

interface ToolInstallDefinition {
  label: string;
  macPackage: string;
  windowsPackage: string;
  linuxPackage: string;
  probe: string[];
}

const TOOL_INSTALLS: Record<ToolInstallKey, ToolInstallDefinition> = {
  sevenZip: {
    label: '7-Zip',
    macPackage: '7zip',
    windowsPackage: '7zip.7zip',
    linuxPackage: 'p7zip-full',
    probe: ['7zz', '7z'],
  },
  rar: {
    label: 'RAR',
    macPackage: 'rar',
    windowsPackage: 'RARLab.WinRAR',
    linuxPackage: 'rar',
    probe: ['rar'],
  },
  unrar: {
    label: 'UnRAR',
    macPackage: 'unrar',
    windowsPackage: 'RARLab.WinRAR',
    linuxPackage: 'unrar',
    probe: ['unrar'],
  },
  zstd: {
    label: 'Zstandard',
    macPackage: 'zstd',
    windowsPackage: 'Facebook.Zstandard',
    linuxPackage: 'zstd',
    probe: ['zstd'],
  },
  brotli: {
    label: 'Brotli',
    macPackage: 'brotli',
    windowsPackage: 'Brotli.Brotli',
    linuxPackage: 'brotli',
    probe: ['brotli'],
  },
  lz4: {
    label: 'LZ4',
    macPackage: 'lz4',
    windowsPackage: 'lz4.lz4',
    linuxPackage: 'lz4',
    probe: ['lz4'],
  },
};

export const ToolInstallService = {
  async install(name: string): Promise<string> {
    const definition = TOOL_INSTALLS[name as ToolInstallKey];
    if (!definition) {
      throw new Error(`Automatic installation is not available for "${name}".`);
    }

    const installed = name === 'sevenZip'
      ? !!findSevenZip()
      : definition.probe.some((tool) => !!findTool(tool));
    if (installed) {
      return `${definition.label} is already installed.`;
    }

    switch (process.platform) {
      case 'darwin':
        return installOnMac(definition);
      case 'win32':
        return installOnWindows(definition);
      default:
        return installOnLinux(definition);
    }
  },
};

async function installOnMac(definition: ToolInstallDefinition): Promise<string> {
  const brew = findTool('brew');
  if (!brew) {
    throw new Error(
      `Homebrew is required to install ${definition.label}. Install Homebrew first, then run: brew install ${definition.macPackage}`
    );
  }

  const result = await run(brew, ['install', definition.macPackage]);
  if (!result.succeeded) {
    throw new Error(result.stderr || result.stdout || `Failed to install ${definition.label}.`);
  }

  return `${definition.label} installed successfully via Homebrew.`;
}

async function installOnWindows(definition: ToolInstallDefinition): Promise<string> {
  const winget = findTool('winget');
  if (winget) {
    const result = await run(winget, [
      'install',
      '--id',
      definition.windowsPackage,
      '--accept-package-agreements',
      '--accept-source-agreements',
    ]);
    if (result.succeeded) {
      return `${definition.label} installed successfully via winget.`;
    }
  }

  const choco = findTool('choco');
  if (choco) {
    const result = await run(choco, ['install', definition.linuxPackage, '-y']);
    if (result.succeeded) {
      return `${definition.label} installed successfully via Chocolatey.`;
    }
  }

  throw new Error(
    `Could not install ${definition.label} automatically. Install it with winget or Chocolatey and try again.`
  );
}

async function installOnLinux(definition: ToolInstallDefinition): Promise<string> {
  const apt = findTool('apt-get');
  if (apt) {
    throw new Error(
      `Automatic Linux installs are not run from inside the app. Install ${definition.label} with: sudo apt-get install -y ${definition.linuxPackage}`
    );
  }

  const dnf = findTool('dnf');
  if (dnf) {
    throw new Error(
      `Automatic Linux installs are not run from inside the app. Install ${definition.label} with: sudo dnf install -y ${definition.linuxPackage}`
    );
  }

  const pacman = findTool('pacman');
  if (pacman) {
    throw new Error(
      `Automatic Linux installs are not run from inside the app. Install ${definition.label} with: sudo pacman -S ${definition.linuxPackage}`
    );
  }

  throw new Error(`No supported package manager was detected for installing ${definition.label}.`);
}
