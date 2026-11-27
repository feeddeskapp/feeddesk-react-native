export interface DeviceSnapshot {
  device?: string;
  deviceModel?: string;
  os?: string;
  osVersion?: string;
  appVersion?: string;
  buildNumber?: string;
}

export interface DeviceInfoSource {
  snapshot(): Promise<DeviceSnapshot>;
}

export interface PlatformLike {
  OS: string;
  Version?: string | number;
  constants?: Record<string, unknown>;
}

function str(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value ? value : undefined;
}

function compact(snapshot: DeviceSnapshot): DeviceSnapshot {
  return Object.fromEntries(Object.entries(snapshot).filter(([, v]) => v !== undefined && v !== '')) as DeviceSnapshot;
}

export class PlatformDeviceInfo implements DeviceInfoSource {
  constructor(private readonly platform: PlatformLike) {}

  async snapshot(): Promise<DeviceSnapshot> {
    const c = this.platform.constants ?? {};
    if (this.platform.OS === 'ios') {
      const idiom = str(c.interfaceIdiom);
      return compact({
        os: str(c.systemName) ?? 'iOS',
        osVersion: str(c.osVersion) ?? str(this.platform.Version),
        device: idiom === 'pad' ? 'iPad' : idiom === 'phone' ? 'iPhone' : idiom,
      });
    }
    if (this.platform.OS === 'android') {
      const brand = str(c.Brand) ?? str(c.Manufacturer);
      const model = str(c.Model);
      return compact({
        os: 'Android',
        osVersion: str(c.Release) ?? str(this.platform.Version),
        device: model,
        deviceModel: brand && model ? `${brand} ${model}` : model,
      });
    }
    return compact({ os: this.platform.OS, osVersion: str(this.platform.Version) });
  }
}

export interface ReactNativeDeviceInfoModule {
  getDeviceId?(): string;
  getModel?(): string;
  getBrand?(): string;
  getSystemName?(): string;
  getSystemVersion?(): string;
  getVersion?(): string;
  getBuildNumber?(): string;
}

export function reactNativeDeviceInfo(module: ReactNativeDeviceInfoModule | { default: ReactNativeDeviceInfoModule }): DeviceInfoSource {
  const m = ('default' in module && module.default ? module.default : module) as ReactNativeDeviceInfoModule;
  const call = (fn?: () => string) => {
    try {
      return fn ? str(fn.call(m)) : undefined;
    } catch {
      return undefined;
    }
  };
  return {
    snapshot: async () =>
      compact({
        device: call(m.getDeviceId),
        deviceModel: call(m.getModel),
        os: call(m.getSystemName),
        osVersion: call(m.getSystemVersion),
        appVersion: call(m.getVersion),
        buildNumber: call(m.getBuildNumber),
      }),
  };
}

export interface ExpoDeviceModule {
  modelId?: string | null;
  modelName?: string | null;
  osName?: string | null;
  osVersion?: string | null;
}

export interface ExpoApplicationModule {
  nativeApplicationVersion?: string | null;
  nativeBuildVersion?: string | null;
}

export function expoDeviceInfo(device: ExpoDeviceModule, application?: ExpoApplicationModule): DeviceInfoSource {
  return {
    snapshot: async () =>
      compact({
        device: str(device.modelId) ?? str(device.modelName),
        deviceModel: str(device.modelName),
        os: str(device.osName),
        osVersion: str(device.osVersion),
        appVersion: str(application?.nativeApplicationVersion),
        buildNumber: str(application?.nativeBuildVersion),
      }),
  };
}

export class LayeredDeviceInfo implements DeviceInfoSource {
  private cached: Promise<DeviceSnapshot> | null = null;

  constructor(private readonly layers: Array<DeviceInfoSource | DeviceSnapshot | undefined>) {}

  snapshot(): Promise<DeviceSnapshot> {
    this.cached ??= this.resolve();
    return this.cached;
  }

  private async resolve(): Promise<DeviceSnapshot> {
    let out: DeviceSnapshot = {};
    for (const layer of this.layers) {
      if (!layer) continue;
      const value = 'snapshot' in layer && typeof layer.snapshot === 'function' ? await layer.snapshot().catch(() => ({})) : (layer as DeviceSnapshot);
      out = { ...out, ...compact(value) };
    }
    return out;
  }
}
