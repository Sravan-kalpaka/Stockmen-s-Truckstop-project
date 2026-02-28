// --- ENUMS ---

export enum ParkingType {
  RESERVATION = 'RESERVATION',
  GENERAL = 'GENERAL'
}

export enum ParkingMode {
  DAILY = 'DAILY',             // $20/day
  MONTHLY = 'MONTHLY',         // $280/month
  MONTHLY_400 = 'MONTHLY_400'  // $400/month
}

// --- INTERFACES ---

export interface Transaction {
  amount: number;
  date: string;
}

export interface TruckSlot {
  id: string;              // e.g. "R-1" or "G-5"
  displayId: number;       // e.g. 1 or 5
  section: 'RESERVED' | 'GENERAL';
  type: ParkingType;
  isOccupied: boolean;
  truckImageUrl?: string;  // Made optional just in case image fails to load
  
  // Optional fields for occupied slots
  companyName?: string;
  truckNumber?: string;
  trailerNumber?: string;
  phoneNumber?: string;
  
  // Duration & Payment
  checkInTime?: string;
  stayDays?: number;        // How many days they paid for initially
  pendingDays?: number;     // Manual pending days added by dispatcher
  autoPendingDays?: number; // Calculated overstay days (logic)
  
  remainingDays?: string;   // UI Helper: Holds the label like "3 DAYS LEFT" or "EXP TODAY"
  
  receiptNumber?: string;
  discount?: number;
  totalAmount?: number;
  parkingMode?: ParkingMode;
  notes?: string;
  
  // Financial History
  transactions?: Transaction[];
  
  // UI Helper flags
  isOverdue?: boolean;      // Triggers red alert color
}

export interface ParkingRecord extends TruckSlot {
  // History records have a checkout time
  checkOutTime?: string;
}

// --- FIXED INTERFACE ---
// Added 'title' and relaxed 'type' to allow AI generated content
export interface TruckInsight {
  title: string;
  content: string;
  type?: string; 
}

// --- ELECTRON INTEGRATION ---
export interface IElectronAPI {
  minimize: () => void;
  // Add other IPC methods here if needed for strict typing
}

declare global {
  interface Window {
    electron: IElectronAPI;
  }
}