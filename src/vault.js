'use strict';
/** Encrypted-at-rest vault: AES-256-GCM, key from scrypt(passphrase). */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VAULT_VERSION = 1;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function defaultHome() {
  return process.env.MCPHOLD_HOME || path.join(require('node:os').homedir(), '.mcphold');
}
function deriveKey(passphrase, salt) {
  return crypto.scryptSync(String(passphrase), salt, 32, SCRYPT);
}
function emptyData() { return { secrets: {}, tasks: [], notes: {}, audit: [] }; }

class Vault {
  constructor(file, key, salt, data) {
    this.file = file; this.key = key; this.salt = salt; this.data = data;
  }
  static vaultPath(home) { return path.join(home || defaultHome(), 'vault.json'); }

  static exists(home) { return fs.existsSync(Vault.vaultPath(home)); }

  /** Open existing vault, or create a new one when opts.create is true. */
  static open({ home, passphrase, create = false } = {}) {
    if (!passphrase) {
      throw new Error('No master passphrase. Set MCPHOLD_PASSPHRASE or pass --passphrase-file <file>.');
    }
    const file = Vault.vaultPath(home);
    if (!fs.existsSync(file)) {
      if (!create) {
        throw new Error(`No vault at ${file}. Run "mcphold init" first.`);
      }
      const salt = crypto.randomBytes(16);
      const vault = new Vault(file, deriveKey(passphrase, salt), salt, emptyData());
      vault.save();
      return vault;
    }
    let envelope;
    try { envelope = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { throw new Error(`Vault file ${file} is not valid JSON.`); }
    if (envelope.version !== VAULT_VERSION || !envelope.kdf || !envelope.cipher) {
      throw new Error(`Vault file ${file} has an unsupported format.`);
    }
    const salt = Buffer.from(envelope.kdf.salt, 'base64');
    const key = deriveKey(passphrase, salt);
    let plaintext;
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.cipher.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(envelope.cipher.tag, 'base64'));
      plaintext = Buffer.concat([
        decipher.update(Buffer.from(envelope.cipher.data, 'base64')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new Error('Could not unlock vault: wrong passphrase or corrupted vault file.');
    }
    const data = { ...emptyData(), ...JSON.parse(plaintext) };
    return new Vault(file, key, salt, data);
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(this.data), 'utf8'), cipher.final()]);
    const envelope = {
      version: VAULT_VERSION,
      kdf: { name: 'scrypt', salt: this.salt.toString('base64'), ...SCRYPT, maxmem: undefined },
      cipher: {
        name: 'aes-256-gcm',
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        data: data.toString('base64'),
      },
    };
    const tmp = `${this.file}.tmp-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    try { fs.chmodSync(this.file, 0o600); } catch { /* Windows */ }
  }

  audit(tool, detail) {
    this.data.audit.push({ at: new Date().toISOString(), tool, detail: String(detail || '') });
    if (this.data.audit.length > 500) this.data.audit = this.data.audit.slice(-500);
  }
}

function mask(value) {
  const v = String(value);
  if (v.length <= 4) return '••••';
  return `${v.slice(0, 2)}••••${v.slice(-2)}`;
}

module.exports = { Vault, mask, defaultHome, VAULT_VERSION };
