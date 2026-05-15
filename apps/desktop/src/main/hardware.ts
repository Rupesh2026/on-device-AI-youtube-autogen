import { ipcMain } from 'electron';
import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import fs from 'fs/promises';

const execAsync = promisify(exec);

class HardwareService {
  async checkSpecs() {
    const totalMem = os.totalmem() / (1024 ** 3);
    const cpuCores = os.cpus().length;

    // Simple GPU check for Windows (using wmic)
    let gpu = 'Unknown';
    try {
      const { stdout } = await execAsync('wmic path win32_VideoController get name');
      gpu = stdout.split('\n')[1]?.trim() || 'Unknown';
    } catch (e) {
      console.error('GPU check failed', e);
    }

    return {
      ram: `${totalMem.toFixed(2)} GB`,
      cores: cpuCores,
      gpu: gpu,
      isSufficient: totalMem >= 8, // Minimum 8GB RAM for Gemma
    };
  }

  async installOllama() {
    // For MVP: In production, this would download the official installer.
    // Here, we check if ollama exists, otherwise we signal the user to install.
    try {
      await execAsync('ollama --version');
      return { success: true, message: 'Ollama already installed' };
    } catch (e) {
      return { success: false, message: 'Ollama not found. Please install from ollama.com' };
    }
  }

  async downloadGemma() {
    try {
      // This runs the actual local pull of the gemma model
      const process = exec('ollama pull gemma');

      return new Promise((resolve, reject) => {
        process.on('close', (code) => {
          code === 0 ? resolve({ success: true }) : reject(new Error('Pull failed'));
        });
      });
    } catch (e) {
      return { success: false, error: e.message };
    }
  }
}

const hardwareService = new HardwareService();

// IPC Handlers for the Frontend
ipcMain.handle('check-hardware', async () => {
  return await hardwareService.checkSpecs();
});

ipcMain.handle('setup-ollama', async () => {
  const check = await hardwareService.installOllama();
  if (!check.success) return check;

  return await hardwareService.downloadGemma();
});
