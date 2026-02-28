import { TruckSlot, ParkingRecord } from '../types';

// Helper to check if we are running inside the Electron App
const isElectron = () => {
  return typeof (window as any).require === 'function';
};

// Helper to safely get the communication bridge (IPC Renderer)
const getIpc = () => {
  if (isElectron()) {
    return (window as any).require('electron').ipcRenderer;
  }
  console.warn("App is running in Browser Mode. Data will not save to disk.");
  return null;
};

/**
 * 1. LOAD DATA
 * Reads the 'db.json' file from Documents/Stockmen_Data
 */
export const loadInitialData = async () => {
  const ipc = getIpc();
  if (ipc) {
    try {
      // Ask the Main Computer for the data
      return await ipc.invoke('get-data');
    } catch (err) {
      console.error("DB Load Error (File likely busy):", err);
      // CRITICAL FIX: Return null instead of empty arrays. 
      // This tells App.tsx to keep the current trucks on the screen and just show "OFFLINE" until the next successful read.
      return null; 
    }
  }
  return null;
};

/**
 * 2. CHECK IN (SAVE TRUCK)
 * Logic: Get current data -> Find specific slot -> Update it -> Save everything
 */
export const syncCheckIn = async (slotData: TruckSlot) => {
  const ipc = getIpc();
  if (ipc) {
    try {
      // 1. Get fresh data from disk
      const db = await ipc.invoke('get-data');
      
      // SAFETY CATCH: Don't overwrite if DB is temporarily locked
      if (!db || !db.active) throw new Error("Database temporarily locked. Aborting save to prevent data wipe.");

      // 2. Sanitize data (strip React stuff)
      const cleanData = JSON.parse(JSON.stringify(slotData));

      // 3. Find and Update
      const index = db.active.findIndex((s: any) => s.id === cleanData.id);
      if (index >= 0) {
        db.active[index] = cleanData; // Update existing
      } else {
        db.active.push(cleanData); // Add new
      }

      // 4. Save back to disk
      await ipc.invoke('save-data', db);
      return { success: true };

    } catch (err) {
      console.error("Check-In Error:", err);
      return { success: false };
    }
  }
  return { success: true };
};

/**
 * 3. CHECK OUT (VACATE TRUCK)
 * Logic: Get current data -> Move from Active to History -> Save everything
 */
export const syncCheckOut = async (payload: { record: ParkingRecord, slotId: string }) => {
  const ipc = getIpc();
  if (ipc) {
    try {
      // 1. Get fresh data
      const db = await ipc.invoke('get-data');
      
      // SAFETY CATCH
      if (!db || !db.active || !db.history) throw new Error("Database temporarily locked. Aborting checkout.");

      // 2. Remove from Active List
      db.active = db.active.filter((s: any) => s.id !== payload.slotId);

      // 3. Sanitize Record
      const cleanRecord = JSON.parse(JSON.stringify(payload.record));
      
      // 4. Add Checkout Timestamp
      cleanRecord.checkOutTime = new Date().toISOString();

      // 5. Add to History (Prevent duplicates check)
      const alreadyInHistory = db.history.some((h: any) => 
        h.id === cleanRecord.id && 
        h.checkInTime === cleanRecord.checkInTime
      );
      
      if (!alreadyInHistory) {
        db.history.push(cleanRecord);
      }

      // 6. Save back to disk
      const result = await ipc.invoke('save-data', db);
      
      if (!result) {
        throw new Error("File Write Failed");
      }
      return { success: true };

    } catch (err: any) {
      console.error("Checkout Failed:", err);
      throw new Error(err.message || "Save Error");
    }
  }
  return { success: true };
};

/**
 * 4. EXPORT TO EXCEL
 * Triggers the Excel generation on the Desktop.
 */
export const exportData = async () => {
  const ipc = getIpc();
  if (ipc) {
    return await ipc.invoke('export-data');
  }
  return { success: false };
};