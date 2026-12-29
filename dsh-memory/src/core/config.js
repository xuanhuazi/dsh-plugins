import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_CONFIG = Object.freeze({
  autoMemoryEnabled: true,
  indexBudgetLines: 200,
  indexBudgetBytes: 25600,
  indexWarnRatio: 0.8,
  instructionBudgetBytes: 16384,
  maxTopicBytes: 16384,
  searchResultLimit: 10,
});

const RULES = {
  autoMemoryEnabled: { type: 'boolean' },
  indexBudgetLines: { type: 'int', min: 1, max: 100000 },
  indexBudgetBytes: { type: 'int', min: 256, max: 10000000 },
  indexWarnRatio: { type: 'number', min: 0.1, max: 1 },
  instructionBudgetBytes: { type: 'int', min: 256, max: 10000000 },
  maxTopicBytes: { type: 'int', min: 256, max: 10000000 },
  searchResultLimit: { type: 'int', min: 1, max: 100 },
};

export function validateConfigPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('配置必须是 JSON 对象。');
  const out = {};
  for (const [key, value] of Object.entries(patch)) {
    const rule = RULES[key];
    if (!rule) throw new Error(`未知配置项：${key}`);
    if (rule.type === 'boolean') {
      if (typeof value !== 'boolean') throw new Error(`${key} 必须是布尔值。`);
    } else if (rule.type === 'int') {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < rule.min || value > rule.max) {
        throw new Error(`${key} 必须是 ${rule.min} 到 ${rule.max} 之间的整数。`);
      }
    } else {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < rule.min || value > rule.max) {
        throw new Error(`${key} 必须是 ${rule.min} 到 ${rule.max} 之间的数字。`);
      }
    }
    out[key] = value;
  }
  return out;
}

export function configPath(rootDir) {
  return path.join(rootDir, 'config.json');
}

export async function loadConfig(rootDir) {
  const file = configPath(rootDir);
  const warnings = [];
  let raw;
  try {
    raw = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('配置不是 JSON 对象');
  } catch (e) {
    if (e && e.code !== 'ENOENT') warnings.push(`config.json 无法读取或格式非法，已回退默认配置：${e.message || e}`);
    return { config: { ...DEFAULT_CONFIG }, warnings, exists: false };
  }
  const config = { ...DEFAULT_CONFIG };
  for (const [key, value] of Object.entries(raw)) {
    if (!RULES[key]) continue;
    try {
      const checked = validateConfigPatch({ [key]: value });
      config[key] = checked[key];
    } catch (e) {
      warnings.push(`配置项 ${key} 非法，已回退默认值：${e.message || e}`);
    }
  }
  return { config, warnings, exists: true };
}

export async function saveConfig(rootDir, patch) {
  const checked = validateConfigPatch(patch);
  const { config } = await loadConfig(rootDir);
  const next = { ...config, ...checked };
  await fs.mkdir(rootDir, { recursive: true });
  const file = configPath(rootDir);
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    await fs.writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    await fs.rename(tmp, file);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
  return { config: next };
}
