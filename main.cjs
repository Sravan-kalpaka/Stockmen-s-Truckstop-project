const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const xlsx = require('xlsx');

// --- FILE PATHS ---
// Database stays securely in Documents folder so it survives app updates
const DATA_DIR = path.join(app.getPath('documents'), 'Stockmen_Data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// THE FIX: app.getPath('desktop') finds the true desktop, even if OneDrive is running!
const EXPORT_DIR = path.join(app.getPath('desktop'), 'Stockmens_Reports');

// Ensure folders exist immediately on startup
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(EXPORT_DIR)) fs.mkdirSync(EXPORT_DIR, { recursive: true });

let mainWindow;

function createWindow() {
  // Safe icon check: prevents crash if icon.ico is missing during development
  let iconPath = path.join(__dirname, 'build', 'icon.ico');
  if (!fs.existsSync(iconPath)) {
      iconPath = undefined;
  }

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    frame: false, // Frameless for your custom header UI
    show: false,  // Hide until ready (prevents white flickering)
    webPreferences: {
      nodeIntegration: true, 
      contextIsolation: false, 
      devTools: true // Keep true for debugging if needed
    },
    icon: iconPath 
  });

  // --- FORCE FULL SCREEN / MAXIMIZE ---
  mainWindow.maximize(); 
  mainWindow.show(); 

  // --- VITE / PRODUCTION ROUTING ---
  if (!app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173');
    console.log("Running in DEVELOPMENT Mode");
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
    console.log("Running in PRODUCTION Mode");
  }

  // Open external links in the user's real browser (Chrome/Edge), not inside the app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

// --- APP LIFECYCLE ---
app.on('ready', createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ==========================================
//  DATABASE LOGIC (Critical Safety)
// ==========================================

// 1. ATOMIC READ (Prevents Data Wiping)
const readDb = () => {
  try {
    // If no DB exists yet, start fresh
    if (!fs.existsSync(DB_FILE)) return { active: [], history: [] };
    
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    
    if (!data.trim()) throw new Error("File appears empty (Zero Bytes)");

    const parsed = JSON.parse(data);
    
    if (!parsed.active || !Array.isArray(parsed.active)) {
        throw new Error("Invalid DB Structure: Missing 'active' array");
    }
    
    return parsed;
  } catch (err) {
    console.error("❌ CRITICAL DB READ ERROR:", err.message);
    // Returning null triggers the frontend safety net (prevents Phantom Wipe)
    return null; 
  }
};

// 2. ATOMIC WRITE (Unbreakable)
const writeDb = (data) => {
  try {
    const tempFile = path.join(DATA_DIR, 'db.json.tmp');
    
    // Write to a temporary file first
    fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
    
    // Backup existing DB just in case, then rename temp file (Atomic swap)
    if (fs.existsSync(DB_FILE)) {
        fs.copyFileSync(DB_FILE, path.join(DATA_DIR, 'db_backup.json'));
    }
    fs.renameSync(tempFile, DB_FILE);
    
    return true;
  } catch (err) {
    console.error("❌ DB WRITE ERROR:", err);
    return false;
  }
};

// ==========================================
//  EXPORT ENGINE (Shared by UI and Background Timer)
// ==========================================

const performExcelExport = () => {
    try {
        const db = readDb();
        if (!db) throw new Error("Cannot read DB for export");

        const dateStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format

        // Helper to cleanly format columns for Excel
        const formatForExcel = (trucks) => trucks.map(t => ({
            "Slot ID": t.id,
            "Company Name": t.companyName || "-",
            "Truck #": t.truckNumber || "-",
            "Trailer #": t.trailerNumber || "-",
            "Phone Number": t.phoneNumber || "-",
            "Check-In Date": t.checkInTime ? new Date(t.checkInTime).toLocaleString() : "-",
            "Stay Days": t.stayDays || 1,
            "Amount Paid": t.totalAmount ? `$${t.totalAmount.toFixed(2)}` : "$0.00"
        }));

        // ------------------------------------------------
        // FILE 1: DAILY SNAPSHOT (Active Units, Separated Tabs)
        // ------------------------------------------------
        const activeReserved = db.active.filter(t => t.isOccupied && t.section === 'RESERVED');
        const activeGeneral = db.active.filter(t => t.isOccupied && t.section === 'GENERAL');

        const dailyWorkbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(dailyWorkbook, xlsx.utils.json_to_sheet(formatForExcel(activeReserved)), "Reserved Active");
        xlsx.utils.book_append_sheet(dailyWorkbook, xlsx.utils.json_to_sheet(formatForExcel(activeGeneral)), "General Active");

        // Overwrites the same day file to prevent duplicates
        const dailyPath = path.join(EXPORT_DIR, `Daily_Report_${dateStr}.xlsx`);
        xlsx.writeFile(dailyWorkbook, dailyPath);

        // ------------------------------------------------
        // FILE 2: MASTER ARCHIVE (Sorted & Deduplicated)
        // ------------------------------------------------
        let allRecords = [...db.active.filter(t => t.isOccupied), ...(db.history || [])];

        // Sort by Newest Check-In Date First
        allRecords.sort((a, b) => new Date(b.checkInTime || 0).getTime() - new Date(a.checkInTime || 0).getTime());

        const uniqueMaster = [];
        const seenSet = new Set();

        // Filter duplicates strictly by exact visit metrics
        allRecords.forEach(t => {
            const company = (t.companyName || '').trim().toUpperCase();
            const truck = (t.truckNumber || '').trim().toUpperCase();
            const trailer = (t.trailerNumber || '').trim().toUpperCase();
            const phone = (t.phoneNumber || '').trim().toUpperCase();
            
            const uniqueKey = `${company}|${truck}|${trailer}|${phone}`;
            
            // First time seen (newest) gets kept, older copies are dropped
            if (!seenSet.has(uniqueKey)) {
                seenSet.add(uniqueKey);
                uniqueMaster.push(t);
            }
        });

        const masterWorkbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(masterWorkbook, xlsx.utils.json_to_sheet(formatForExcel(uniqueMaster)), "Master Database");

        // "00_" permanently forces Windows to pin it to the top of the folder
        const masterPath = path.join(EXPORT_DIR, `00_Master_Archive.xlsx`);
        xlsx.writeFile(masterWorkbook, masterPath);

        return { success: true, path: EXPORT_DIR };

    } catch (err) {
        console.error("Export Failed:", err);
        return { success: false, error: err.message };
    }
};

// ==========================================
//  IPC HANDLERS (The Bridge to React UI)
// ==========================================

ipcMain.handle('get-data', async () => {
    const data = readDb();
    if (data === null) {
        throw new Error("DATABASE_READ_FAILED"); 
    }
    return data;
});

ipcMain.handle('save-data', async (event, data) => {
    return writeDb(data);
});

// Triggered when user clicks "Export Data" button
ipcMain.handle('export-data', async () => {
    return performExcelExport();
});

ipcMain.on('trigger-print', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) {
        win.webContents.print({ silent: false, printBackground: true });
    }
});

ipcMain.on('minimize-window', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.minimize();
});

// ==========================================
//  BACKGROUND AUTOMATION (10:30 PM EXPORT)
// ==========================================
let lastAutoExportDate = "";

setInterval(() => {
    const now = new Date();
    const todayStr = now.toDateString();
    
    // 22:30 = 10:30 PM
    if (now.getHours() === 22 && now.getMinutes() === 30 && lastAutoExportDate !== todayStr) {
        console.log("BACKGROUND JOB: Running 10:30 PM Auto-Export...");
        const result = performExcelExport();
        if (result.success) {
            lastAutoExportDate = todayStr;
            console.log("BACKGROUND JOB: Export Successful.");
        } else {
            console.error("BACKGROUND JOB FAILED:", result.error);
        }
    }
}, 30000); // Check the time safely every 30 seconds