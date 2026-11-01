import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell 
} from 'recharts';
import { TruckSlot, ParkingType, TruckInsight, ParkingMode, ParkingRecord } from './types';
import { getTruckImage } from './constants';
import { getTruckerInsight } from './services/ollamaService';
import { syncCheckIn, syncCheckOut, loadInitialData, exportData } from './services/dbService'; 
import ParkingSlot from './components/ParkingSlot';

// --- CONFIGURATION ---
const RESERVED_LOT_COUNT = 15; 
const GENERAL_LOT_COUNT = 60;    
const DAILY_RATE = 20.00;
const MONTHLY_RATE = 280.00;
const MONTHLY_400_RATE = 400.00; 
const MASTER_PIN = "1234";
const BUSINESS_PHONE = "+1 651-455-3044";
const BUSINESS_ADDRESS = "501 Farwell Ave, South St. Paul, MN 55075";

const VOUCHER_BOTTOM_GRAPHIC = "https://cdn-icons-png.flaticon.com/512/1584/1584808.png"; 

// --- ERROR BOUNDARY ---
class ErrorBoundary extends React.Component<{children: React.ReactNode}, {hasError: boolean}> {
  constructor(props: any) { super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError(error: any) { return { hasError: true }; }
  componentDidCatch(error: any, errorInfo: any) { console.error("CRITICAL APP ERROR:", error, errorInfo); }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center text-red-500 font-black text-center p-10">
          <h1 className="text-6xl oswald mb-4">SYSTEM INTERRUPT</h1>
          <p className="text-zinc-400 mb-8">The dashboard encountered a critical error. Data is safe.</p>
          <button onClick={() => window.location.reload()} className="bg-red-600 hover:bg-red-500 text-white px-8 py-4 rounded-xl uppercase tracking-widest">REBOOT SYSTEM</button>
        </div>
      );
    }
    return this.props.children;
  }
}

const TruckLogo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M19 6H17V3C17 2.44772 16.5523 2 16 2H3C2.44772 2 2 2.44772 2 3V16C2 16.5523 2.44772 17 3 17H4.08C4.55 18.72 6.13 20 8 20C9.87 20 11.45 18.72 11.92 17H16.08C16.55 18.72 18.13 20 20 20C21.87 20 23.45 18.72 23.92 17H24V11L21 6H19ZM8 18.5C7.17 18.5 6.5 17.83 6.5 17C6.5 16.17 7.17 15.5 8 15.5C8.83 15.5 9.5 16.17 9.5 17C9.5 17.83 8.83 18.5 8 18.5ZM20 18.5C19.17 18.5 18.5 17.83 18.5 17C18.5 16.17 19.17 15.5 20 15.5C20.83 15.5 21.5 16.17 21.5 17C21.5 17.83 20.83 18.5 20 18.5ZM19 12H21.5L22.7 14H19V12ZM4 4H15V14H11.92C11.45 12.28 9.87 11 8 11C6.13 11 4.55 12.28 4.08 14H4V4Z" />
  </svg>
);

interface MonthlyRow {
  id: number; 
  slot: string;
  company: string;
  truck: string;
  trailer: string;
  phone: string;
  payment: string;
  monthDate: string;
  due: string;
}

const formatDateIn = (dateString?: string) => {
  if (!dateString) return '-';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }).toUpperCase();
};

const formatPhoneNumber = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
};

const AppContent: React.FC = () => {
  const [slots, setSlots] = useState<TruckSlot[]>([]);
  const [history, setHistory] = useState<ParkingRecord[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<TruckSlot | null>(null);
  const [issuedVoucher, setVoucherData] = useState<TruckSlot | null>(null);
  const [reportData, setReportData] = useState<{ title: string; data: any[] } | null>(null);
  const [insight, setInsight] = useState<TruckInsight | null>(null);
  const [dbConnected, setDbConnected] = useState<boolean>(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isLocked, setIsLocked] = useState(true);
  const [pinEntry, setPinEntry] = useState("");
  const [showLogs, setShowLogs] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  
  const [showMonthly, setShowMonthly] = useState(false);
  const [showOverstayMonitor, setShowOverstayMonitor] = useState(false);
  const [monthlyRows, setMonthlyRows] = useState<MonthlyRow[]>([]);
  const [draggedNotebookIndex, setDraggedNotebookIndex] = useState<number | null>(null);

  const [isSaving, setIsSaving] = useState(false); 
  const [suggestions, setSuggestions] = useState<ParkingRecord[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [logTab, setLogTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE'); 
  const [searchQuery, setSearchQuery] = useState("");
  const [exportMessage, setExportMessage] = useState("");
  const [showVacateConfirm, setShowVacateConfirm] = useState(false);

  const isProcessing = useRef(false);
  const recentlyVacated = useRef<Set<string>>(new Set());
  const recentlyModified = useRef<Set<string>>(new Set());
  const lastAutoExportDate = useRef<string>("");

  const [formData, setFormData] = useState({
    companyName: '', truckNumber: '', trailerNumber: '', phoneNumber: '', receiptNumber: '', stayDays: 1, pendingDays: 0, parkingMode: ParkingMode.DAILY, discount: 0, notes: ''
  });

  const truckInputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (truckInputRef.current && !truckInputRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const calculateExpiryDate = (checkInStr: string | undefined, stayDays: number): Date => {
    const date = new Date(checkInStr || Date.now()); date.setDate(date.getDate() + Number(stayDays)); date.setHours(15, 0, 0, 0); return date;
  };

  const getAutoPendingDays = (checkInStr: string | undefined, stayDays: number): number => {
    if (!checkInStr) return 0;
    const expiry = calculateExpiryDate(checkInStr, stayDays);
    const now = new Date();
    if (now <= expiry) return 0;
    return Math.ceil((now.getTime() - expiry.getTime()) / (1000 * 60 * 60 * 24));
  };

  const getStatusLabel = (checkInStr: string | undefined, stayDays: number) => {
    if (!checkInStr) return "";
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const checkIn = new Date(checkInStr); checkIn.setHours(0, 0, 0, 0);
    const expiry = new Date(checkIn); expiry.setDate(expiry.getDate() + stayDays);
    const diffDays = Math.round((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    const realNow = new Date();
    const realExpiryCutoff = new Date(expiry); realExpiryCutoff.setHours(15, 0, 0, 0); 
    if (realNow > realExpiryCutoff) return "OVERSTAY";
    return `${Math.max(0, diffDays)}`;
  };

  const calculateExpiryString = (checkInStr: string | undefined, stayDays: number) => {
    const date = calculateExpiryDate(checkInStr, stayDays);
    return date.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  };

  const refreshAllData = useCallback(async () => {
    if (isProcessing.current) return;
    try {
      const localSlots: TruckSlot[] = [];
      for (let i = 1; i <= RESERVED_LOT_COUNT; i++) localSlots.push({ id: `R-${i}`, displayId: i, section: 'RESERVED', type: ParkingType.RESERVATION, isOccupied: false, truckImageUrl: getTruckImage(i - 1), }); 
      for (let i = 1; i <= GENERAL_LOT_COUNT; i++) localSlots.push({ id: `G-${i}`, displayId: i, section: 'GENERAL', type: ParkingType.GENERAL, isOccupied: false, truckImageUrl: getTruckImage(i + 14), }); 

      const data = await loadInitialData();
      
      if (!data || !data.active) { 
        setDbConnected(false); 
        if (slots.length === 0) setSlots(localSlots);
        return; 
      }
      
      const mergedSlots = localSlots.map(ls => {
        if (recentlyVacated.current.has(ls.id)) return ls;
        if (recentlyModified.current.has(ls.id)) { return slots.find(s => s.id === ls.id) || ls; }
        const remote = data.active.find((rs: any) => rs.id === ls.id);
        if (remote) { 
          const autoPending = getAutoPendingDays(remote.checkInTime, remote.stayDays || 1); 
          const label = getStatusLabel(remote.checkInTime, remote.stayDays || 1); 
          return { ...ls, ...remote, truckImageUrl: ls.truckImageUrl, isOccupied: !!remote.isOccupied, autoPendingDays: autoPending, remainingDays: label, isOverdue: autoPending > 0 }; 
        }
        return ls;
      });
      setSlots(mergedSlots); setHistory(data.history || []); setDbConnected(true);
    } catch (err) { console.error("Data refresh failed", err); }
  }, [slots]); 

  useEffect(() => {
    const initInsight = async () => { await refreshAllData(); setIsInitializing(false); try { const result = await getTruckerInsight(); if (result) setInsight(result); } catch (e) { } };
    initInsight();
  }, []); 

  useEffect(() => { const interval = setInterval(refreshAllData, 30000); return () => clearInterval(interval); }, [refreshAllData]);

  useEffect(() => {
    const savedMonthly = localStorage.getItem('stockmens_monthly_notebook');
    let loadedRows: MonthlyRow[] = [];
    if (savedMonthly) { try { loadedRows = JSON.parse(savedMonthly); } catch (e) { loadedRows = []; } }
    if (loadedRows.length < 30) {
        const rowsNeeded = 30 - loadedRows.length;
        const emptyRows = Array.from({ length: rowsNeeded }, (_, i) => ({ id: Date.now() + i + Math.random(), slot: '', company: '', truck: '', trailer: '', phone: '', payment: '', monthDate: '', due: '' }));
        loadedRows = [...loadedRows, ...emptyRows];
    }
    setMonthlyRows(loadedRows);
  }, []);

  const handleMonthlyChange = (id: number, field: keyof MonthlyRow, value: string) => {
    let finalValue = field === 'phone' ? formatPhoneNumber(value) : value.toUpperCase();
    const updatedRows = monthlyRows.map(row => row.id === id ? { ...row, [field]: finalValue } : row);
    setMonthlyRows(updatedRows); localStorage.setItem('stockmens_monthly_notebook', JSON.stringify(updatedRows));
  };

  const handleNotebookDragStart = (index: number) => setDraggedNotebookIndex(index);
  const handleNotebookDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleNotebookDrop = (targetIndex: number) => {
    if (draggedNotebookIndex === null || draggedNotebookIndex === targetIndex) return;
    const updated = [...monthlyRows];
    const [movedRow] = updated.splice(draggedNotebookIndex, 1);
    updated.splice(targetIndex, 0, movedRow);
    setMonthlyRows(updated); localStorage.setItem('stockmens_monthly_notebook', JSON.stringify(updated)); setDraggedNotebookIndex(null);
  };

  const addNotebookLine = () => {
    const newRow: MonthlyRow = { id: Date.now() + Math.random(), slot: '', company: '', truck: '', trailer: '', phone: '', payment: '', monthDate: '', due: '' };
    const updated = [...monthlyRows, newRow];
    setMonthlyRows(updated); localStorage.setItem('stockmens_monthly_notebook', JSON.stringify(updated));
  };

  const deleteNotebookLine = (id: number) => {
    const updated = monthlyRows.filter(row => row.id !== id);
    setMonthlyRows(updated); localStorage.setItem('stockmens_monthly_notebook', JSON.stringify(updated));
  };

  const handleForceSync = async () => {
    if (!(window as any).require) { alert("Sync is only available in the Desktop App."); return; }
    setExportMessage("EXPORTING...");
    const result = await exportData();
    if (result.success) { setExportMessage("EXPORT COMPLETE"); } 
    else { setExportMessage("EXPORT FAILED"); }
    setTimeout(() => setExportMessage(""), 5000);
  };

  useEffect(() => {
    const checkTime = async () => {
        const now = new Date(); const hour = now.getHours(); const minute = now.getMinutes(); const todayStr = now.toDateString(); 
        if (hour === 22 && minute === 30 && lastAutoExportDate.current !== todayStr) {
            if ((window as any).require) { try { await exportData(); setExportMessage("AUTO-EXPORT COMPLETE (10:30 PM)"); lastAutoExportDate.current = todayStr; setTimeout(() => setExportMessage(""), 5000); } catch (e) { } }
        }
    };
    const timeInterval = setInterval(checkTime, 30000); return () => clearInterval(timeInterval);
  }, []);

  const handleTruckNumberChange = (val: string) => {
    const formatted = val.toUpperCase(); setFormData(prev => ({ ...prev, truckNumber: formatted }));
    if (formatted.length > 1 && selectedSlot && !selectedSlot.isOccupied) {
        const matches = (Array.isArray(history) ? history : []).filter(h => h && h.truckNumber && String(h.truckNumber).toUpperCase().includes(formatted));
        const uniqueMatches = new Map(); matches.forEach(m => { const key = `${m.companyName}-${m.trailerNumber}`; if (!uniqueMatches.has(key)) uniqueMatches.set(key, m); });
        setSuggestions(Array.from(uniqueMatches.values()).slice(0, 5)); setShowSuggestions(true);
    } else { setShowSuggestions(false); }
  };

  const applySuggestion = (record: ParkingRecord) => { setFormData(prev => ({ ...prev, companyName: record.companyName || '', trailerNumber: record.trailerNumber || '', phoneNumber: record.phoneNumber || '', truckNumber: record.truckNumber || '' })); setShowSuggestions(false); };
  const handleLogClick = (record: any) => { if (record && record.isOccupied) { const liveSlot = slots.find(s => s && s.id === record.id); if (liveSlot) handleSlotClick(liveSlot); } };
  const handleDragStart = (e: React.DragEvent, slot: TruckSlot) => { e.dataTransfer.setData("slotId", slot.id); e.dataTransfer.effectAllowed = "move"; };
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); };
  const handleDrop = async (e: React.DragEvent, targetSlot: TruckSlot) => {
    e.preventDefault(); const sourceId = e.dataTransfer.getData("slotId"); if (!sourceId || sourceId === targetSlot.id) return; if (targetSlot.isOccupied) { alert("Target slot is occupied!"); return; }
    isProcessing.current = true; const sourceSlot = slots.find(s => s.id === sourceId); if (!sourceSlot) { isProcessing.current = false; return; }
    const newTarget = { ...sourceSlot, id: targetSlot.id, displayId: targetSlot.displayId, section: targetSlot.section, type: targetSlot.type, truckImageUrl: targetSlot.truckImageUrl };
    const newSource = { ...targetSlot, id: sourceSlot.id, displayId: sourceSlot.displayId, section: sourceSlot.section, type: sourceSlot.type, isOccupied: false, companyName: '', truckNumber: '', checkInTime: undefined, truckImageUrl: sourceSlot.truckImageUrl };
    setSlots(prev => prev.map(s => { if (s.id === targetSlot.id) return newTarget; if (s.id === sourceSlot.id) return newSource; return s; }));
    await syncCheckIn(newTarget); await syncCheckOut({ record: newSource as any, slotId: sourceId } as any); 
    setTimeout(async () => { await refreshAllData(); isProcessing.current = false; }, 2000);
  };

  const analytics = useMemo(() => {
    const isSameDay = (d1: Date, d2: Date) => d1.getDate() === d2.getDate() && d1.getMonth() === d2.getMonth() && d1.getFullYear() === d2.getFullYear();
    const today = new Date();
    const getRevenueForDate = (dateObj: Date) => {
      let sum = 0; [...slots, ...history].forEach(record => { if (!record) return; if (record.transactions && Array.isArray(record.transactions)) { record.transactions.forEach((t: any) => { if (t && t.date && isSameDay(new Date(t.date), dateObj)) sum += t.amount; }); } else { if (record.checkInTime && isSameDay(new Date(record.checkInTime), dateObj)) sum += (record.totalAmount || 0); } }); return sum;
    };
    const totalRevenue = getRevenueForDate(today);
    const occupiedCount = slots.filter(s => s && s.isOccupied).length;
    const occupancyRate = slots.length > 0 ? Math.round((occupiedCount / slots.length) * 100) : 0;
    const reservedOcc = slots.filter(s => s && s.section === 'RESERVED' && s.isOccupied).length;
    const generalOcc = slots.filter(s => s && s.section === 'GENERAL' && s.isOccupied).length;
    const pieData = [{ name: 'Reserved', value: reservedOcc, color: '#f59e0b' }, { name: 'General', value: generalOcc, color: '#10b981' }];
    const last7Days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return d; }).reverse();
    const revenueData = last7Days.map(dateObj => ({ date: dateObj.toLocaleDateString().slice(0, 5), amount: getRevenueForDate(dateObj) }));
    const hours = new Array(24).fill(0); [...history, ...slots.filter(s => s && s.isOccupied)].forEach(record => { if (record && record.checkInTime) { const hour = new Date(record.checkInTime).getHours(); if (!isNaN(hour)) hours[hour]++; } });
    const maxHour = hours.indexOf(Math.max(...hours));
    const busyTimeLabel = `${maxHour % 12 || 12} ${maxHour >= 12 ? 'PM' : 'AM'} - ${(maxHour + 1) % 12 || 12} ${maxHour + 1 >= 12 ? 'PM' : 'AM'}`;
    return { totalRevenue, occupiedCount, occupancyRate, reservedOcc, generalOcc, pieData, revenueData, busyTimeLabel };
  }, [history, slots]);

  // --- CRITICAL FIX: DATA PROTECTION AND UNIQUE KEYS ---
  const filteredHistory = useMemo(() => { 
    const validHistory = Array.isArray(history) ? history.filter(h => h != null) : [];
    const ghosts = slots.filter(s => s && s.isOccupied && s.isOverdue); 
    let combined = [...ghosts, ...validHistory];
    
    // Completely safe math sorting
    combined.sort((a, b) => { 
      const tA = a && a.checkInTime ? new Date(a.checkInTime).getTime() : 0;
      const tB = b && b.checkInTime ? new Date(b.checkInTime).getTime() : 0;
      const validA = isNaN(tA) ? 0 : tA;
      const validB = isNaN(tB) ? 0 : tB;
      return validB - validA; 
    });
    
    const uniqueEntries = new Map(); const distinctHistory: any[] = [];
    combined.forEach(record => { 
      if (!record) return; 
      const safeCompany = String(record.companyName || '').trim();
      const safeTruck = String(record.truckNumber || '').trim();
      const safeTrailer = String(record.trailerNumber || '').trim();
      const safePhone = String(record.phoneNumber || '').trim();
      const key = `${safeCompany}|${safeTruck}|${safeTrailer}|${safePhone}`.toUpperCase(); 
      if (!uniqueEntries.has(key)) { uniqueEntries.set(key, true); distinctHistory.push(record); } 
    });
    
    if (!searchQuery) return distinctHistory; 
    const q = String(searchQuery).toLowerCase().trim(); 
    return distinctHistory.filter(h => {
      if (!h) return false;
      return String(h.companyName || '').toLowerCase().includes(q) || 
             String(h.truckNumber || '').toLowerCase().includes(q) || 
             String(h.trailerNumber || '').toLowerCase().includes(q);
    }); 
  }, [history, slots, searchQuery]);

  const filteredActive = useMemo(() => { 
    const active = slots.filter(s => s && s.isOccupied && !s.isOverdue); 
    if (!searchQuery) return active; 
    const q = String(searchQuery).toLowerCase().trim(); 
    return active.filter(s => {
      if (!s) return false;
      return String(s.companyName || '').toLowerCase().includes(q) || 
             String(s.truckNumber || '').toLowerCase().includes(q) || 
             String(s.trailerNumber || '').toLowerCase().includes(q);
    }); 
  }, [slots, searchQuery]);

  const activeReserved = useMemo(() => filteredActive.filter(s => s && s.section === 'RESERVED'), [filteredActive]);
  const activeGeneral = useMemo(() => filteredActive.filter(s => s && s.section === 'GENERAL'), [filteredActive]);
  const overdueSlots = useMemo(() => slots.filter(s => s && s.isOccupied && s.isOverdue), [slots]);

  const handlePrint = () => { if ((window as any).require) { try { const electron = (window as any).require('electron'); electron.ipcRenderer.send('trigger-print'); } catch (e) { alert("PRINTER ERROR: Ensure you are running the .exe file."); } } else { alert("Print is only available in the Desktop App."); } };
  const handleMinimize = () => { if ((window as any).require) { try { const electron = (window as any).require('electron'); electron.ipcRenderer.send('minimize-window'); } catch (e) { console.error("Minimize failed", e); } } };
  const handleLock = () => { setPinEntry(""); setIsLocked(true); };
  const getRate = () => { if (formData.parkingMode === ParkingMode.MONTHLY) return MONTHLY_RATE; if (formData.parkingMode === ParkingMode.MONTHLY_400) return MONTHLY_400_RATE; return DAILY_RATE; };
  const calculateTotalCost = () => { const days = Number(formData.stayDays); const pending = Number(formData.pendingDays); const discount = Number(formData.discount) || 0; let stayCost = 0; if (formData.parkingMode === ParkingMode.DAILY) { stayCost = days * DAILY_RATE; } else { const blocks = Math.ceil(days / 30); const rate = formData.parkingMode === ParkingMode.MONTHLY ? MONTHLY_RATE : MONTHLY_400_RATE; stayCost = blocks * rate; } const pendingCost = pending * DAILY_RATE; return Math.max(0, (stayCost + pendingCost) - discount); };
  const totalAmountDue = calculateTotalCost();
  const getProjectedStayDays = (slot: TruckSlot, addedDays: number, now: Date = new Date()): number => {
    if (!slot.isOccupied) return addedDays;
    const currentExpiry = calculateExpiryDate(slot.checkInTime, slot.stayDays || 0);
    if (now > currentExpiry) {
      const checkInDate = new Date(slot.checkInTime || now); checkInDate.setHours(0,0,0,0);
      const todayDate = new Date(); todayDate.setHours(0,0,0,0);
      const daysPassed = Math.round((todayDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24));
      return daysPassed + addedDays;
    }
    return (slot.stayDays || 0) + addedDays;
  };

  const isVoucherSidePanel = !issuedVoucher && !!selectedSlot?.isOccupied;
  // Side voucher previews the extended expiry live; nothing is saved until "Update Info / Extend Stay".
  const previewExtraDays = Number(formData.stayDays) || 0;
  const sideVoucher = isVoucherSidePanel && selectedSlot
    ? (previewExtraDays > 0 ? { ...selectedSlot, stayDays: getProjectedStayDays(selectedSlot, previewExtraDays) } : selectedSlot)
    : null;
  const voucherData = issuedVoucher ?? sideVoucher;
  const currentAutoPending = selectedSlot?.isOccupied ? getAutoPendingDays(selectedSlot.checkInTime, selectedSlot.stayDays || 1) : 0;
  const handlePinInput = (digit: string) => { if (pinEntry.length < 4) { const newPin = pinEntry + digit; setPinEntry(newPin); if (newPin.length === 4 && newPin === MASTER_PIN) { setIsLocked(false); setPinEntry(""); } else if (newPin.length === 4) { setTimeout(() => setPinEntry(""), 500); } } };
  const handleSlotClick = useCallback((slot: TruckSlot) => { setSelectedSlot(slot); setShowVacateConfirm(false); setFormData({ companyName: slot.companyName || '', truckNumber: slot.truckNumber || '', trailerNumber: slot.trailerNumber || '', phoneNumber: slot.phoneNumber || '', receiptNumber: slot.receiptNumber || '', stayDays: slot.isOccupied ? 0 : 1, pendingDays: 0, parkingMode: slot.parkingMode || ParkingMode.DAILY, discount: 0, notes: slot.notes || '' }); setSuggestions([]); setShowSuggestions(false); }, []);
  const handleGenerateReport = (title: string, data: any[]) => { setReportData({ title, data }); };

  const executeCheckIn = async () => { if (!selectedSlot) return; isProcessing.current = true; recentlyModified.current.add(selectedSlot.id); const now = new Date(); const currentTransactionCost = calculateTotalCost(); const newTransaction = { amount: currentTransactionCost, date: now.toISOString() }; const existingTransactions = (selectedSlot as any).transactions || []; const updatedTransactions = [...existingTransactions, newTransaction]; const addedDays = Number(formData.stayDays); const newTotalStayDays = getProjectedStayDays(selectedSlot, addedDays, now); const newTotalAmount = (selectedSlot.isOccupied ? (selectedSlot.totalAmount || 0) : 0) + currentTransactionCost; const checkInTimeValue = selectedSlot.isOccupied ? (selectedSlot.checkInTime || now.toLocaleString()) : now.toLocaleString(); const updatedSlot: TruckSlot = { ...selectedSlot, isOccupied: true, companyName: formData.companyName, truckNumber: formData.truckNumber, trailerNumber: formData.trailerNumber, phoneNumber: formData.phoneNumber, receiptNumber: formData.receiptNumber, stayDays: newTotalStayDays, pendingDays: 0, discount: Number(formData.discount), totalAmount: newTotalAmount, parkingMode: formData.parkingMode, checkInTime: checkInTimeValue, notes: formData.notes, autoPendingDays: 0, isOverdue: false, transactions: updatedTransactions as any }; setSlots(prev => prev.map(s => s.id === selectedSlot.id ? updatedSlot : s)); setVoucherData(updatedSlot); setSelectedSlot(null); await syncCheckIn(updatedSlot); setTimeout(() => { recentlyModified.current.delete(updatedSlot.id); isProcessing.current = false; refreshAllData(); }, 10000); };
  const handleFinalVacate = async () => { if (!selectedSlot) return; const slotId = selectedSlot.id; isProcessing.current = true; setIsSaving(true); recentlyVacated.current.add(slotId); try { const checkInDate = new Date(selectedSlot.checkInTime || new Date()); const now = new Date(); const isSameDay = checkInDate.getDate() === now.getDate() && checkInDate.getMonth() === now.getMonth() && checkInDate.getFullYear() === now.getFullYear(); let finalAmount = selectedSlot.totalAmount; let finalTransactions = (selectedSlot as any).transactions || []; if (isSameDay) { finalAmount = 0; finalTransactions = []; alert("SAME DAY VACATE DETECTED: Stay has been refunded. Revenue adjusted to $0."); } const rawSlot = JSON.parse(JSON.stringify(selectedSlot)); const finalSlot = { ...rawSlot, totalAmount: finalAmount, pendingDays: Number(formData.pendingDays) || 0, transactions: finalTransactions }; await syncCheckOut({ record: finalSlot, slotId: selectedSlot.id }); await new Promise(r => setTimeout(r, 2000)); setSlots(prev => prev.map(s => s.id === selectedSlot.id ? { ...s, isOccupied: false, companyName: '', truckNumber: '', trailerNumber: '', phoneNumber: '', receiptNumber: '', totalAmount: 0, stayDays: 1, pendingDays: 0, autoPendingDays: 0, checkInTime: undefined, notes: '', isOverdue: false, transactions: [] } : s)); setShowVacateConfirm(false); setSelectedSlot(null); isProcessing.current = false; await refreshAllData(); } catch (e) { console.error("Vacate Error:", e); alert(`ERROR: Could not save vacation to database. \nDetails: ${e instanceof Error ? e.message : 'Unknown Error'}`); } finally { setIsSaving(false); isProcessing.current = false; setTimeout(() => recentlyVacated.current.delete(slotId), 5000); } };

  const bgStyle = { backgroundImage: `radial-gradient(#27272a 1px, transparent 1px), radial-gradient(#27272a 1px, transparent 1px)`, backgroundSize: '20px 20px', backgroundPosition: '0 0, 10px 10px', backgroundColor: '#09090b' };

  if (isLocked) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 text-white" style={bgStyle}>
        <div className="mb-12 text-center flex flex-col items-center"><TruckLogo className="h-24 w-24 text-amber-500 mb-6 drop-shadow-2xl opacity-90" /><h1 className="oswald text-6xl font-black text-white italic uppercase leading-none tracking-tighter">STOCKMEN'S</h1><p className="text-amber-500 font-bold uppercase tracking-widest text-xs mt-2">Parking Control Suite</p></div>
        <div className="flex gap-4 mb-10">{[0, 1, 2, 3].map(i => (<div key={i} className={`w-4 h-4 rounded-full border-2 transition-all duration-300 ${pinEntry.length > i ? 'bg-amber-500 border-amber-500 scale-110 shadow-[0_0_15px_rgba(245,158,11,0.5)]' : 'border-zinc-800'}`} />))}</div>
        <div className="grid grid-cols-3 gap-5">{['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'DEL'].map(val => (<button key={val} onClick={() => val === 'CLR' ? setPinEntry('') : val === 'DEL' ? setPinEntry(prev => prev.slice(0, -1)) : handlePinInput(val)} className="w-20 h-20 bg-white text-black rounded-2xl text-2xl font-black hover:bg-amber-500 hover:text-black transition-all active:scale-90 flex items-center justify-center shadow-lg border border-zinc-300">{val}</button>))}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-white p-6 sm:p-10 select-none relative overflow-hidden" style={bgStyle}>
      
      {/* NUCLEAR CSS INJECTION TO FORCE UP/DOWN ARROWS */}
      <style>{`
        input[type="number"] {
          -moz-appearance: auto !important;
          -webkit-appearance: auto !important;
          appearance: auto !important;
        }
        input[type="number"]::-webkit-inner-spin-button,
        input[type="number"]::-webkit-outer-spin-button {
          -webkit-appearance: inner-spin-button !important;
          appearance: inner-spin-button !important;
          opacity: 1 !important;
          display: flex !important;
          cursor: pointer;
        }
      `}</style>
      
      {isSaving && <div className="fixed inset-0 z-[200] bg-black/90 flex flex-col items-center justify-center backdrop-blur-md"><div className="animate-spin rounded-full h-24 w-24 border-t-4 border-b-4 border-amber-500 mb-8"></div><h2 className="oswald text-4xl font-black text-white uppercase tracking-widest animate-pulse">SAVING DATA...</h2></div>}

      <div className="relative z-10">
        <header className="relative flex flex-col xl:flex-row justify-between items-center mb-10 gap-6 bg-zinc-950/80 backdrop-blur-sm p-5 xl:px-8 rounded-3xl border border-zinc-800/50 shadow-2xl">
          <div className="absolute top-3 right-4 z-50 flex gap-2">
             <button onClick={handleLock} className="bg-zinc-800 hover:bg-amber-500 hover:text-black text-zinc-400 h-10 w-10 rounded-2xl transition-colors shadow-lg flex items-center justify-center border border-zinc-700 active:scale-90 group"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg></button>
             <button onClick={handleMinimize} className="bg-zinc-900 hover:bg-red-600 text-zinc-500 hover:text-white h-10 w-10 rounded-2xl transition-colors shadow-lg flex items-center justify-center border border-zinc-800 active:scale-90"><div className="w-4 h-0.5 bg-current"></div></button>
          </div>
          
          <div className="flex flex-col lg:flex-row items-center gap-6 w-full xl:w-auto mt-8 xl:mt-0">
            <div className="flex items-center gap-4 justify-center w-full lg:w-auto lg:border-r border-zinc-800 pb-4 lg:pb-0 lg:pr-6 border-b lg:border-b-0">
                <TruckLogo className="h-16 w-16 text-amber-500 drop-shadow-xl transform scale-x-[-1]" />
                <div className="flex flex-col text-center lg:text-left">
                    <h1 className="oswald text-4xl sm:text-5xl lg:text-6xl font-black tracking-tighter uppercase text-white drop-shadow-lg leading-none whitespace-nowrap">STOCKMEN'S <span className="text-amber-500">TRUCKSTOP</span></h1>
                    <div className="flex items-center justify-center lg:justify-start gap-2 mt-1">
                        <div className={`h-2 w-2 rounded-full ${dbConnected ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,1)]' : 'bg-red-500 animate-pulse'}`} />
                        <p className={`text-[10px] font-black uppercase tracking-[0.3em] ${dbConnected ? 'text-emerald-400' : 'text-red-500'}`}>SYSTEM STATUS: {dbConnected ? 'ONLINE & CONNECTED' : 'OFFLINE'}</p>
                    </div>
                </div>
            </div>
            
            <div className="flex flex-col justify-center w-full lg:w-auto">
              <p className="text-zinc-400 font-bold uppercase tracking-[0.4em] text-[10px] text-center lg:text-left mb-3">{BUSINESS_ADDRESS}</p>
              <div className="flex flex-wrap gap-2 justify-center lg:justify-start">
                {overdueSlots.length > 0 ? (
                  <button onClick={() => setShowOverstayMonitor(true)} className="bg-rose-600 hover:bg-rose-500 text-white px-3 py-2 rounded-lg font-black uppercase text-[10px] tracking-widest transition-all shadow-[0_0_15px_rgba(225,29,72,0.6)] animate-pulse flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                    {overdueSlots.length} OVERDUE
                  </button>
                ) : (
                  <button onClick={() => setShowOverstayMonitor(true)} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-500 hover:text-white px-3 py-2 rounded-lg font-bold uppercase text-[10px] tracking-widest transition-all border border-zinc-700 shadow-lg flex items-center gap-1">
                    0 OVERDUE
                  </button>
                )}
                <button onClick={() => setShowMonthly(true)} className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-2 rounded-lg font-bold uppercase text-[10px] tracking-widest transition-all shadow-lg border border-blue-500">Monthly</button>
                <button onClick={() => setShowLogs(true)} className="bg-zinc-800 hover:bg-zinc-700 text-white px-3 py-2 rounded-lg font-bold uppercase text-[10px] tracking-widest border border-zinc-700 transition-colors shadow-lg">Logs</button>
                <button onClick={() => setShowAnalytics(true)} className="bg-amber-600 hover:bg-amber-500 text-black px-3 py-2 rounded-lg font-bold uppercase text-[10px] tracking-widest transition-all shadow-lg">Stats</button>
                <button onClick={handleForceSync} className="bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white px-3 py-2 rounded-lg font-black uppercase text-[10px] tracking-widest transition-all flex items-center gap-1 shadow-[0_0_20px_rgba(16,185,129,0.3)] active:scale-95">
                  <svg className="w-3 h-3 animate-spin-slow" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  EXPORT
                </button>
                {exportMessage && <span className="text-[10px] uppercase font-black text-emerald-400 flex items-center animate-pulse ml-2">{exportMessage}</span>}
              </div>
            </div>
          </div>
          
          <div className="bg-black/50 p-5 rounded-3xl border border-zinc-800 flex items-center justify-center w-full xl:w-auto shadow-inner min-w-[160px] mt-4 xl:mt-0">
            <div className="text-center xl:text-right">
              <p className="text-[10px] text-zinc-400 font-black uppercase tracking-widest mb-1">Active Slots</p>
              <p className="oswald text-4xl xl:text-5xl font-black text-amber-500 leading-none">{slots.filter(s => s.isOccupied).length}<span className="text-zinc-600 text-2xl xl:text-3xl">/{slots.length}</span></p>
            </div>
          </div>
        </header>

        {showOverstayMonitor && (
          <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[70] flex items-center justify-center p-6">
            <div className="bg-zinc-950 border-2 border-rose-600 rounded-[2rem] w-full max-w-5xl h-[80vh] flex flex-col p-8 overflow-hidden shadow-[0_0_80px_rgba(225,29,72,0.15)] relative">
                <div className="flex justify-between items-center mb-8 border-b border-zinc-800 pb-6">
                    <div className="flex items-center gap-6">
                        <div className="bg-rose-600/20 p-4 rounded-3xl border border-rose-500/30 text-rose-500 animate-pulse">
                            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                        </div>
                        <div>
                            <h2 className="oswald text-5xl font-black italic uppercase text-rose-500 tracking-tighter leading-none mb-1">ACTION CENTER</h2>
                            <p className="text-zinc-400 font-bold uppercase tracking-[0.2em] text-[10px]">IMMEDIATE CLEARANCE OR PAYMENT REQUIRED</p>
                        </div>
                    </div>
                    <button onClick={() => setShowOverstayMonitor(false)} className="bg-zinc-800 p-3 rounded-full hover:bg-rose-500 text-zinc-400 hover:text-white transition-all shadow-lg border border-zinc-700"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l12 12"/></svg></button>
                </div>
                
                <div className="flex-1 overflow-auto bg-black/40 rounded-3xl border border-zinc-800 shadow-inner">
                    <table className="w-full text-left text-sm border-collapse">
                        <thead className="sticky top-0 bg-zinc-900 z-10 text-[10px] uppercase font-black text-zinc-500 tracking-widest border-b-4 border-zinc-800">
                            <tr>
                                <th className="p-5 pl-8">Lot #</th>
                                <th className="p-5">Company Entity</th>
                                <th className="p-5">Truck #</th>
                                <th className="p-5">Phone Number</th>
                                <th className="p-5 text-rose-500">Days Late</th>
                                <th className="p-5 text-right pr-8">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/50">
                            {overdueSlots.map((slot) => (
                                <tr key={slot.id} className="hover:bg-zinc-800/60 transition-colors group">
                                    <td className="p-5 pl-8 font-black oswald text-3xl text-rose-500">{slot.id}</td>
                                    <td className="p-5 font-black uppercase text-white tracking-wider max-w-[200px] truncate" title={slot.companyName}>{slot.companyName}</td>
                                    <td className="p-5 font-black text-amber-500 text-lg">{slot.truckNumber}</td>
                                    <td className="p-5 font-mono text-zinc-400">{slot.phoneNumber}</td>
                                    <td className="p-5 font-black text-rose-500 text-2xl drop-shadow-[0_0_10px_rgba(225,29,72,0.8)]">+{slot.autoPendingDays}D</td>
                                    <td className="p-5 pr-8 text-right">
                                        <button 
                                            onClick={() => handleSlotClick(slot)} 
                                            className="bg-rose-600 hover:bg-rose-500 text-white px-8 py-3 rounded-xl font-black uppercase text-xs tracking-widest shadow-lg transition-all active:scale-95 border-b-4 border-rose-800 hover:border-rose-600"
                                        >
                                            Manage Unit
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {overdueSlots.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="p-16 text-center">
                                        <div className="flex flex-col items-center justify-center opacity-30">
                                            <svg className="w-20 h-20 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                                            <p className="font-black uppercase tracking-[0.3em] text-xl">ALL CLEAR</p>
                                            <p className="text-zinc-400 font-bold uppercase tracking-widest text-xs mt-2">No overstayed vehicles currently detected.</p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
          </div>
        )}

        {showMonthly && (
          <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-50 flex items-center justify-center p-6">
            <div className="bg-zinc-900 border-2 border-zinc-800 rounded-[2rem] w-full max-w-7xl h-[90vh] flex flex-col p-8 shadow-2xl relative overflow-hidden">
                <div className="flex justify-between items-center mb-6">
                    <h2 className="oswald text-5xl font-black italic uppercase text-blue-500 tracking-tighter">MONTHLY NOTEBOOK</h2>
                    <div className="flex gap-4">
                      <button onClick={addNotebookLine} className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg font-bold uppercase text-xs tracking-widest flex items-center gap-2"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"/></svg>Add Line</button>
                      <button onClick={() => setShowMonthly(false)} className="bg-zinc-800 p-2 rounded-full hover:bg-red-500 transition-colors"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg></button>
                    </div>
                </div>
                
                <div className="flex-1 overflow-auto bg-black/30 rounded-3xl border border-zinc-800">
                    <table className="w-full text-left text-sm border-collapse">
                        <thead className="sticky top-0 bg-zinc-900 z-10 text-[10px] uppercase font-black text-zinc-500 tracking-widest">
                            <tr>
                                <th className="p-4 border-b border-zinc-700 w-16">No.</th>
                                <th className="p-4 border-b border-zinc-700">Slot #</th>
                                <th className="p-4 border-b border-zinc-700">Company Name</th>
                                <th className="p-4 border-b border-zinc-700">Truck #</th>
                                <th className="p-4 border-b border-zinc-700">Trailer #</th>
                                <th className="p-4 border-b border-zinc-700">Phone</th>
                                <th className="p-4 border-b border-zinc-700">Payment</th>
                                <th className="p-4 border-b border-zinc-700">Month/Date</th>
                                <th className="p-4 border-b border-zinc-700">Due</th>
                                <th className="p-4 border-b border-zinc-700 w-10"></th> 
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800">
                            {monthlyRows.map((row, index) => (
                                <tr key={row.id} className={`hover:bg-zinc-800/30 transition-colors ${draggedNotebookIndex === index ? 'opacity-50 bg-blue-500/10' : ''}`} draggable onDragStart={() => handleNotebookDragStart(index)} onDragOver={handleNotebookDragOver} onDrop={() => handleNotebookDrop(index)}>
                                    <td className="p-4 font-black text-zinc-500 cursor-move select-none" title="Drag to reorder">{index + 1}</td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-white outline-none font-bold uppercase placeholder-zinc-700" placeholder="-" value={row.slot} onChange={(e) => handleMonthlyChange(row.id, 'slot', e.target.value)} /></td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-white outline-none font-bold uppercase placeholder-zinc-700" placeholder="-" value={row.company} onChange={(e) => handleMonthlyChange(row.id, 'company', e.target.value)} /></td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-amber-500 outline-none font-black uppercase placeholder-zinc-700" placeholder="-" value={row.truck} onChange={(e) => handleMonthlyChange(row.id, 'truck', e.target.value)} /></td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-white outline-none font-bold uppercase placeholder-zinc-700" placeholder="-" value={row.trailer} onChange={(e) => handleMonthlyChange(row.id, 'trailer', e.target.value)} /></td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-white outline-none font-bold uppercase placeholder-zinc-700" placeholder="-" value={row.phone} onChange={(e) => handleMonthlyChange(row.id, 'phone', e.target.value)} /></td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-emerald-500 outline-none font-black uppercase placeholder-zinc-700" placeholder="$0.00" value={row.payment} onChange={(e) => handleMonthlyChange(row.id, 'payment', e.target.value)} /></td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-white outline-none font-bold uppercase placeholder-zinc-700" placeholder="MMM-DD" value={row.monthDate} onChange={(e) => handleMonthlyChange(row.id, 'monthDate', e.target.value)} /></td>
                                    <td className="p-2"><input type="text" className="w-full bg-transparent text-rose-500 outline-none font-black uppercase placeholder-zinc-700" placeholder="-" value={row.due} onChange={(e) => handleMonthlyChange(row.id, 'due', e.target.value)} /></td>
                                    <td className="p-2 text-center">
                                      <button onClick={() => deleteNotebookLine(row.id)} className="text-zinc-600 hover:text-red-500 transition-colors" title="Delete Line">
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                                      </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
          </div>
        )}

        {showAnalytics && (
          <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-50 flex items-center justify-center p-6" onClick={() => setShowAnalytics(false)}>
            <div className="bg-zinc-900 border-2 border-zinc-800 rounded-[2rem] w-full max-w-6xl p-10 shadow-2xl relative overflow-y-auto max-h-[90vh]" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-8"><h2 className="oswald text-5xl font-black italic uppercase text-amber-500">MANAGER DASHBOARD</h2><button onClick={() => setShowAnalytics(false)} className="bg-zinc-800 p-2 rounded-full hover:bg-red-500 transition-colors"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg></button></div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8"><div className="bg-black/40 p-6 rounded-3xl border border-zinc-800"><p className="text-zinc-500 font-black uppercase tracking-widest text-xs mb-2">Revenue (Today)</p><p className="text-5xl text-emerald-500 font-black oswald">${analytics.totalRevenue.toLocaleString()}</p></div><div className="bg-black/40 p-6 rounded-3xl border border-zinc-800"><p className="text-zinc-500 font-black uppercase tracking-widest text-xs mb-2">Occupancy Rate</p><p className="text-5xl text-white font-black oswald">{analytics.occupancyRate}%</p><div className="w-full bg-zinc-800 h-2 rounded-full mt-3 overflow-hidden"><div className="bg-amber-500 h-full transition-all duration-1000" style={{width: `${analytics.occupancyRate}%`}}></div></div></div><div className="bg-black/40 p-6 rounded-3xl border border-zinc-800"><p className="text-zinc-500 font-black uppercase tracking-widest text-xs mb-2">Busiest Time of Day</p><p className="text-4xl text-amber-500 font-black oswald">{analytics.busyTimeLabel}</p></div></div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8"><div className="bg-zinc-800/20 p-6 rounded-3xl border border-zinc-800/50 h-[300px] sm:h-[400px]"><p className="text-zinc-400 font-bold uppercase mb-4 text-xs tracking-widest">Revenue (Last 7 Days)</p><ResponsiveContainer width="100%" height="90%"><BarChart data={analytics.revenueData}><CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} /><XAxis dataKey="date" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} /><YAxis stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `$${value}`} /><Tooltip contentStyle={{backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px'}} itemStyle={{color: '#10b981'}} cursor={{fill: '#27272a'}} /><Bar dataKey="amount" fill="#10b981" radius={[4, 4, 0, 0]} barSize={40} /></BarChart></ResponsiveContainer></div><div className="bg-zinc-800/20 p-6 rounded-3xl border border-zinc-800/50 h-[300px] sm:h-[400px] flex flex-col"><p className="text-zinc-400 font-bold uppercase mb-4 text-xs tracking-widest">Lot Occupancy Split</p><div className="flex-1 flex items-center justify-center"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={analytics.pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">{analytics.pieData.map((entry, index) => (<Cell key={`cell-${index}`} fill={entry.color} stroke="none" />))}</Pie><Tooltip contentStyle={{backgroundColor: '#18181b', border: 'none', borderRadius: '8px'}} itemStyle={{color: '#10b981', fontWeight: 'bold'}} /><Legend verticalAlign="bottom" height={36} iconType="circle" /></PieChart></ResponsiveContainer></div></div></div>
            </div>
          </div>
        )}

        {insight && (<div className="bg-zinc-900 border-l-8 border-amber-500 p-8 rounded-r-[2rem] mb-16 shadow-2xl border border-zinc-800/50 text-left relative overflow-hidden group"><p className="text-amber-500 text-[11px] font-black uppercase tracking-[0.4em] mb-2">Dispatcher Insight</p><p className="text-xl sm:text-3xl italic font-black text-zinc-100 leading-tight">"{insight.content}"</p></div>)}

        <section className="mb-20">
          <div className="flex items-center gap-6 mb-10"><h2 className="oswald text-4xl font-black italic uppercase text-amber-500 tracking-tighter">RESERVED LOTS (1-15)</h2><div className="h-px bg-amber-500/20 flex-1"></div></div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-8">{slots.filter(s => s.section === 'RESERVED').map(slot => (<ParkingSlot key={slot.id} slot={slot} onClick={handleSlotClick} onDragStart={handleDragStart} onDragOver={handleDragOver} onDrop={handleDrop} />))}</div>
        </section>

        <section className="mb-20">
          <div className="flex items-center gap-6 mb-10"><h2 className="oswald text-4xl font-black italic uppercase text-zinc-500 tracking-tighter">GENERAL LOTS (1-60)</h2><div className="h-px bg-zinc-800 flex-1"></div></div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-8">{slots.filter(s => s.section === 'GENERAL').map(slot => (<ParkingSlot key={slot.id} slot={slot} onClick={handleSlotClick} onDragStart={handleDragStart} onDragOver={handleDragOver} onDrop={handleDrop} />))}</div>
        </section>

        {showLogs && (
          <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-50 flex items-center justify-center p-6">
            <div className="bg-zinc-900 border-2 border-zinc-800 rounded-[2rem] w-full max-w-7xl h-[85vh] flex flex-col p-8 overflow-hidden shadow-[0_0_100px_rgba(0,0,0,0.8)]">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-6">
                  <div className="flex flex-col md:flex-row gap-8 items-start md:items-end">
                    <h2 className="oswald text-5xl font-black italic uppercase text-amber-500 tracking-tighter leading-none">LOGS ENGINE</h2>
                    <div className="flex bg-black/50 p-1.5 rounded-2xl border border-zinc-800 shadow-inner">
                        <button onClick={() => setLogTab('ACTIVE')} className={`px-8 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-[0.2em] transition-all ${logTab === 'ACTIVE' ? 'bg-amber-500 text-black shadow-lg' : 'text-zinc-500 hover:text-white'}`}>Active Units</button>
                        <button onClick={() => setLogTab('HISTORY')} className={`px-8 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-[0.2em] transition-all ${logTab === 'HISTORY' ? 'bg-amber-500 text-black shadow-lg' : 'text-zinc-500 hover:text-white'}`}>History Archive</button>
                    </div>
                  </div>
                  <div className="relative w-full md:w-[600px] flex items-stretch"><div className="relative flex-1 group"><div className="absolute left-5 top-1/2 -translate-y-1/2 text-zinc-600 group-focus-within:text-amber-500 transition-colors"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg></div><input type="text" placeholder="SEARCH FLEET UNIT OR COMPANY..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value.toUpperCase())} className="w-full bg-black/40 border-2 border-r-0 border-zinc-800 rounded-l-2xl pl-12 pr-10 py-5 text-[11px] font-black uppercase tracking-widest outline-none focus:border-amber-500 transition-all placeholder:text-zinc-700" />{searchQuery && (<button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-600 hover:text-white transition-colors p-1"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg></button>)}</div></div>
                  <button onClick={() => {setShowLogs(false); setSearchQuery('');}} className="bg-zinc-800 text-zinc-400 p-2.5 rounded-2xl hover:bg-red-500 hover:text-white transition-all shadow-lg active:scale-90"><svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg></button>
              </div>
              
              <div className="flex-1 overflow-auto bg-black/20 rounded-3xl border border-zinc-800/50 p-6">
                {logTab === 'ACTIVE' ? (
                  <div className="flex flex-col gap-10">
                    <div className="bg-zinc-900/50 rounded-3xl border border-amber-500/20 p-6">
                       <div className="flex justify-between items-center mb-4 pb-4 border-b border-zinc-800">
                          <h3 className="oswald text-2xl font-black text-amber-500 italic uppercase">Reserved Parking (1-15)</h3>
                          <button onClick={() => handleGenerateReport('RESERVED PARKING (ACTIVE)', activeReserved)} className="bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-[10px] px-4 py-2 rounded-lg tracking-widest transition-all">PRINT REPORT</button>
                       </div>
                       <table className="w-full text-left text-sm border-collapse">
                          <thead className="uppercase tracking-[0.2em] text-[10px] text-zinc-500 font-black">
                            <tr><th className="pb-4">Slot #</th><th className="pb-4">Company</th><th className="pb-4">Truck #</th><th className="pb-4">Trailer #</th><th className="pb-4">Date In</th><th className="pb-4">Days Stay</th><th className="pb-4">Phone</th></tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/40 text-zinc-300 font-medium">
                            {activeReserved.map((s: TruckSlot) => (<tr key={s.id} onClick={() => handleLogClick(s)} className="hover:bg-zinc-800 cursor-pointer transition-colors"><td className="py-3 text-amber-500 font-black">{s.id}</td><td className="py-3 uppercase max-w-[150px] truncate" title={s.companyName}>{s.companyName}</td><td className="py-3">{s.truckNumber}</td><td className="py-3">{s.trailerNumber || '-'}</td><td className="py-3 text-zinc-400">{formatDateIn(s.checkInTime)}</td><td className="py-3 font-bold">{s.stayDays}D</td><td className="py-3 font-mono">{s.phoneNumber}</td></tr>))}
                            {activeReserved.length === 0 && <tr><td colSpan={7} className="py-4 text-center text-zinc-600 italic">No Reserved Units Active (No Overstays)</td></tr>}
                          </tbody>
                       </table>
                    </div>
                    <div className="bg-zinc-900/50 rounded-3xl border border-emerald-500/20 p-6">
                       <div className="flex justify-between items-center mb-4 pb-4 border-b border-zinc-800">
                          <h3 className="oswald text-2xl font-black text-emerald-500 italic uppercase">General Parking (1-60)</h3>
                          <button onClick={() => handleGenerateReport('GENERAL PARKING (ACTIVE)', activeGeneral)} className="bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase text-[10px] px-4 py-2 rounded-lg tracking-widest transition-all">PRINT REPORT</button>
                       </div>
                       <table className="w-full text-left text-sm border-collapse">
                          <thead className="uppercase tracking-[0.2em] text-[10px] text-zinc-500 font-black">
                            <tr><th className="pb-4">Slot #</th><th className="pb-4">Company</th><th className="pb-4">Truck #</th><th className="pb-4">Trailer #</th><th className="pb-4">Date In</th><th className="pb-4">Days Stay</th><th className="pb-4">Phone</th></tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/40 text-zinc-300 font-medium">
                            {activeGeneral.map((s: TruckSlot) => (<tr key={s.id} onClick={() => handleLogClick(s)} className="hover:bg-zinc-800 cursor-pointer transition-colors"><td className="py-3 text-emerald-500 font-black">{s.id}</td><td className="py-3 uppercase max-w-[150px] truncate" title={s.companyName}>{s.companyName}</td><td className="py-3">{s.truckNumber}</td><td className="py-3">{s.trailerNumber || '-'}</td><td className="py-3 text-zinc-400">{formatDateIn(s.checkInTime)}</td><td className="py-3 font-bold">{s.stayDays}D</td><td className="py-3 font-mono">{s.phoneNumber}</td></tr>))}
                            {activeGeneral.length === 0 && <tr><td colSpan={7} className="py-4 text-center text-zinc-600 italic">No General Units Active (No Overstays)</td></tr>}
                          </tbody>
                       </table>
                    </div>
                  </div>
                ) : (
                  <table className="w-full text-left text-sm border-collapse">
                    <thead className="sticky top-0 bg-zinc-900 border-b-2 border-zinc-800 uppercase tracking-[0.2em] text-[10px] text-zinc-500 font-black z-10 shadow-xl">
                      <tr><th className="p-6">Slot #</th><th className="p-6">Company</th><th className="p-6">Truck #</th><th className="p-6">Trailer #</th><th className="p-6">Date In</th><th className="p-6">Days Stay</th><th className="p-6 text-rose-500">Overdue</th><th className="p-6">Phone</th><th className="p-6">Paid</th></tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/40">
                      {/* --- CRITICAL FIX: The completely unique "hist-${i}" Key --- */}
                      {filteredHistory.map((s: any, i: number) => (<tr key={`hist-${s.id}-${i}`} onClick={() => handleLogClick(s)} className={`hover:bg-zinc-800/50 transition-all group ${s.isOccupied ? 'bg-rose-500/10 cursor-pointer hover:bg-rose-500/20' : ''}`}><td className="p-6 font-black oswald text-lg text-amber-500">{s.id}</td><td className="p-6 font-black uppercase text-zinc-100 max-w-[150px] truncate" title={s.companyName}>{s.companyName}</td><td className="p-6 font-mono text-zinc-200">{s.truckNumber}</td><td className="p-6 font-mono text-zinc-200">{s.trailerNumber || '-'}</td><td className="p-6 text-zinc-400 font-bold">{formatDateIn(s.checkInTime)}</td><td className="p-6 font-black">{s.stayDays}D</td><td className="p-6 font-black text-rose-500">{(s.pendingDays || 0) + (s.autoPendingDays || 0)}D {s.isOccupied && <span className="ml-2 text-[10px] bg-rose-500 text-black px-1.5 py-0.5 rounded font-bold">ACTIVE LATE</span>}</td><td className="p-6 font-mono text-zinc-200">{s.phoneNumber}</td><td className="p-6 font-black text-emerald-500">${s.totalAmount?.toFixed(2)}</td></tr>))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {selectedSlot && (
          <div className={`fixed inset-0 bg-black/95 backdrop-blur-xl z-[80] flex items-center justify-center p-6 overflow-y-auto ${isVoucherSidePanel ? 'lg:pr-[30rem]' : ''}`}>
            <div className={`bg-zinc-950 border-4 border-zinc-800 shadow-2xl rounded-[3rem] w-full max-w-4xl p-10 relative my-8`}>
              {showVacateConfirm && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"><div className="bg-zinc-900 border-2 border-red-600 rounded-3xl p-10 text-center max-w-lg shadow-[0_0_50px_rgba(220,38,38,0.5)]"><h3 className="oswald text-4xl font-black text-red-500 uppercase italic mb-4">WAIT! ARE YOU SURE?</h3><p className="text-zinc-400 mb-8 font-bold text-lg">This will remove <span className="text-white">{formData.truckNumber}</span> from Lot {selectedSlot.id}.</p><div className="flex gap-4"><button onClick={handleFinalVacate} className="flex-1 bg-red-600 hover:bg-red-500 text-white font-black py-4 rounded-xl uppercase tracking-widest transition-all">YES, VACATE SLOT</button><button onClick={() => setShowVacateConfirm(false)} className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-white font-black py-4 rounded-xl uppercase tracking-widest transition-all">CANCEL</button></div></div></div>}
              <div className="flex justify-between items-center mb-8 border-b border-zinc-900 pb-6"><div><h2 className="oswald text-6xl font-black italic leading-none uppercase tracking-tighter text-white">LOT {selectedSlot.id}</h2><p className="text-zinc-600 font-black uppercase tracking-widest text-[10px] mt-2 tracking-[0.3em]">{selectedSlot.type} TIER CONTROL</p></div><div className={`px-8 py-3.5 rounded-2xl text-[11px] font-black uppercase tracking-[0.3em] ${selectedSlot.isOccupied ? (selectedSlot.isOverdue ? 'bg-rose-500/10 text-rose-500 animate-pulse' : 'bg-red-500/10 text-red-500') : 'bg-emerald-500/10 text-emerald-500'}`}>{selectedSlot.isOccupied ? (selectedSlot.isOverdue ? 'OVERDUE / OVERSTAY' : 'Occupied') : 'Available'}</div></div>
              <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-6"><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Company Entity</label><input type="text" placeholder="ENTER COMPANY NAME" value={formData.companyName} onChange={e => setFormData({...formData, companyName: e.target.value.toUpperCase()})} className="w-full bg-zinc-100 text-black placeholder:text-zinc-400 p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none transition-all uppercase shadow-inner" /></div><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Dispatch Phone</label><input type="text" placeholder="PHONE NUMBER" value={formData.phoneNumber} onChange={e => setFormData({...formData, phoneNumber: formatPhoneNumber(e.target.value)})} className="w-full bg-zinc-100 text-black placeholder:text-zinc-400 p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none transition-all shadow-inner" /></div></div>
                  
                  <div className="grid grid-cols-3 gap-6 relative"><div className="space-y-2" ref={truckInputRef}><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Unit #</label><input type="text" placeholder="TRUCK ID" value={formData.truckNumber} onChange={e => handleTruckNumberChange(e.target.value)} className={`w-full bg-amber-100 text-black placeholder:text-amber-700/30 p-4 rounded-xl border-4 border-amber-300 focus:border-amber-500 font-black text-xl outline-none transition-all uppercase shadow-inner`} />{showSuggestions && (<div className="absolute top-[105%] left-0 w-full z-[60] bg-zinc-900 border-2 border-amber-500 rounded-xl shadow-2xl overflow-hidden"><ul className="divide-y divide-zinc-800">{suggestions.map((s, idx) => (<li key={idx} onClick={() => applySuggestion(s)} className="px-4 py-3 hover:bg-amber-500 hover:text-black cursor-pointer transition-colors group"><div className="flex justify-between items-center"><span className="font-black text-white group-hover:text-black">{s.truckNumber}</span><span className="text-xs font-bold text-zinc-400 group-hover:text-black/70">{s.companyName}</span></div><div className="text-[10px] text-zinc-500 group-hover:text-black/60 font-mono mt-1">TR: {s.trailerNumber || 'N/A'}</div></li>))}</ul></div>)}</div><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Trailer #</label><input type="text" placeholder="TRAILER ID" value={formData.trailerNumber} onChange={e => setFormData({...formData, trailerNumber: e.target.value.toUpperCase()})} className="w-full bg-zinc-100 text-black placeholder:text-zinc-400 p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none transition-all uppercase shadow-inner" /></div><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Receipt ID</label><input type="text" placeholder="REC-000" value={formData.receiptNumber} onChange={e => setFormData({...formData, receiptNumber: e.target.value.toUpperCase()})} className="w-full bg-zinc-100 text-black placeholder:text-zinc-400 p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none transition-all uppercase shadow-inner" /></div></div>
                  
                  <div className="grid grid-cols-5 gap-6"><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">{selectedSlot.isOccupied ? "Extend Stay (Days)" : "Initial Stay"}</label><input type="number" value={formData.stayDays} onChange={e => setFormData({...formData, stayDays: parseInt(e.target.value) || 0})} className="w-full bg-zinc-100 text-black p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none transition-all shadow-inner" /></div><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Pending Days</label><input type="number" value={formData.pendingDays} onChange={e => setFormData({...formData, pendingDays: parseInt(e.target.value) || 0})} className="w-full bg-zinc-100 text-black p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none transition-all shadow-inner" /></div><div className="space-y-2"><label className="text-xs font-black uppercase text-rose-400 tracking-widest ml-1 drop-shadow-md">Overstay</label><div className="w-full bg-rose-100 text-rose-600 p-4 rounded-xl border-4 border-rose-300 font-black text-xl flex items-center justify-center shadow-inner">{currentAutoPending}</div></div><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Rate Plan</label><select value={formData.parkingMode} onChange={e => { const mode = e.target.value as ParkingMode; setFormData(prev => ({ ...prev, parkingMode: mode, stayDays: (mode === ParkingMode.MONTHLY || mode === ParkingMode.MONTHLY_400) ? 30 : 1 })); }} className="w-full bg-zinc-100 text-black p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none appearance-none shadow-inner"><option value={ParkingMode.DAILY}>Daily ($20)</option><option value={ParkingMode.MONTHLY}>Monthly ($280)</option><option value={ParkingMode.MONTHLY_400}>Monthly ($400)</option></select></div><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Discount ($)</label><input type="number" value={formData.discount} onChange={e => setFormData({...formData, discount: parseFloat(e.target.value) || 0})} className="w-full bg-zinc-100 text-black p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-black text-xl outline-none transition-all shadow-inner" /></div></div>
                  <div className="grid grid-cols-1 gap-6"><div className="space-y-2"><label className="text-xs font-black uppercase text-zinc-400 tracking-widest ml-1 drop-shadow-md">Notes & Alerts</label><textarea placeholder="ENTER DRIVER OR TRUCK NOTES..." value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value.toUpperCase()})} className="w-full bg-zinc-100 text-black placeholder:text-zinc-400 p-4 rounded-xl border-4 border-zinc-300 focus:border-amber-500 font-bold outline-none transition-all uppercase shadow-inner h-24 resize-none" /></div></div>
                  <div className="bg-amber-500 p-5 rounded-3xl flex justify-between items-center text-black mt-8 shadow-2xl border-b-4 border-black/10"><div>{selectedSlot.isOccupied ? (<><p className="text-[10px] font-black uppercase tracking-[0.1em] opacity-60 leading-none mb-1">Extension Fee ({formData.stayDays} New Days + Overstay)</p><p className="oswald text-2xl font-black italic tracking-tighter uppercase leading-none">PAY THIS AMOUNT NOW</p></>) : (<><p className="text-[10px] font-black uppercase tracking-[0.1em] opacity-60 leading-none mb-1">Authorization Summary (Total Stay Cost)</p><p className="oswald text-2xl font-black italic tracking-tighter uppercase leading-none">TOTAL AMOUNT DUE</p></>)}</div><div className="text-right"><p className="oswald text-4xl font-black italic leading-none tracking-tighter">${totalAmountDue.toFixed(2)}</p></div></div>
              </div>
              <div className="flex flex-col gap-3 mt-8">
                  {selectedSlot.isOccupied ? (<><button onClick={executeCheckIn} className="text-amber-500 border-2 border-amber-500/20 bg-amber-500/5 hover:bg-amber-500 hover:text-black font-black text-sm uppercase tracking-[0.3em] py-4 rounded-2xl transition-all">UPDATE INFO / EXTEND STAY</button><button onClick={() => setShowVacateConfirm(true)} className="bg-rose-600 hover:bg-rose-500 text-white font-black text-2xl py-6 rounded-[2rem] uppercase italic shadow-xl active:scale-[0.98] transition-all flex items-center justify-center gap-4"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7l5 5m0 0l-5 5m5-5H6"/></svg>VACATE SLOT & SETTLE ACCOUNT</button></>) : (<button onClick={executeCheckIn} disabled={!formData.companyName} className="bg-white text-black font-black text-2xl py-6 rounded-[2rem] uppercase italic shadow-xl active:scale-[0.98] transition-all disabled:opacity-20">Confirm & Open Voucher</button>)}
                  <button onClick={() => setSelectedSlot(null)} className="text-zinc-600 font-black uppercase tracking-widest py-1 text-[10px]">
                      {showOverstayMonitor ? "Back to Action Center" : "Back to Dashboard"}
                  </button>
              </div>
            </div>
          </div>
        )}

        {reportData && (
          <div className="fixed inset-0 z-[100] voucher-preview-container flex items-center justify-center bg-black/90 p-4 overflow-y-auto">
            <div className="printable-sheet print-visible bg-white text-black w-full max-w-4xl rounded-3xl p-8 md:p-12 relative shadow-2xl overflow-hidden min-h-[80vh] flex flex-col">
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.03]"><TruckLogo className="w-[80%] text-black" /></div>
                <div className="relative z-10 flex-grow"><div className="flex justify-between items-end border-b-[4px] border-black pb-4 mb-6"><div className="flex items-center gap-4"><TruckLogo className="h-16 w-16 text-black" /><div><h1 className="oswald text-4xl font-black uppercase leading-none tracking-tighter">STOCKMEN'S LOG REPORT</h1><p className="text-xs font-bold uppercase tracking-widest text-zinc-500">{new Date().toLocaleString()}</p></div></div><div className="text-right"><p className="text-sm font-black uppercase tracking-widest bg-black text-white px-3 py-1 rounded-lg">{reportData.title}</p></div></div><table className="w-full text-left text-sm border-collapse"><thead className="bg-zinc-100 uppercase tracking-widest text-[10px] font-black border-b-2 border-black"><tr><th className="p-3 text-black">Slot #</th><th className="p-3 text-black">Company</th><th className="p-3 text-black">Truck #</th><th className="p-3 text-black">Trailer #</th><th className="p-3 text-black">Paid Days</th><th className="p-3 text-black text-right">Phone</th></tr></thead><tbody className="divide-y divide-zinc-200">{reportData.data.map((row, i) => (<tr key={i} className="text-xs font-bold uppercase text-zinc-700"><td className="p-3 font-black text-black">{row.id}</td><td className="p-3">{row.companyName}</td><td className="p-3">{row.truckNumber}</td><td className="p-3">{row.trailerNumber || '-'}</td><td className="p-3 font-black">{row.stayDays}D</td><td className="p-3 text-right font-mono">{row.phoneNumber}</td></tr>))}</tbody></table></div>
                <div className="mt-8 flex gap-4 print-hide relative z-20"><button onClick={handlePrint} className="flex-1 bg-black text-white font-black py-4 rounded-xl uppercase tracking-widest hover:bg-zinc-800 transition-all">PRINT REPORT</button><button onClick={() => setReportData(null)} className="flex-1 border-2 border-black font-black py-4 rounded-xl uppercase tracking-widest hover:bg-zinc-100 transition-all">CLOSE</button></div>
            </div>
          </div>
        )}

        {voucherData && (
          <div className={`fixed inset-0 z-[100] voucher-preview-container flex items-center p-4 ${isVoucherSidePanel ? 'justify-end pointer-events-none' : 'justify-center bg-black/90 overflow-y-auto'}`}>
            <div className={`printable-sheet print-visible bg-white text-black w-full max-w-3xl rounded-3xl p-8 md:p-12 relative shadow-2xl overflow-hidden ${isVoucherSidePanel ? 'voucher-side-scale pointer-events-auto' : ''}`}>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.05]"><TruckLogo className="w-[80%] text-black" /></div>
                <div className="relative z-10">
                    <div className="border-b-[6px] border-black pb-4 mb-4 flex items-center gap-6"><TruckLogo className="h-20 w-20 text-black opacity-90" /><div className="text-left"><h1 className="oswald text-6xl font-black italic tracking-tighter leading-none mb-1 text-black uppercase">STOCKMEN'S TRUCKSTOP</h1><p className="font-bold text-sm uppercase tracking-[0.1em] text-zinc-800">{BUSINESS_ADDRESS} | {BUSINESS_PHONE}</p></div></div>
                    <div className="flex justify-between items-end mb-8 border-b-2 border-zinc-200 pb-2"><h2 className="oswald text-4xl font-black italic tracking-tighter uppercase text-zinc-900 leading-none text-left">PARKING VOUCHER</h2><div className="text-right"><p className="text-[10px] font-black text-zinc-400 uppercase tracking-widest mb-1">ARRIVE TIME AND DATE</p><p className="text-xl font-bold italic font-mono uppercase text-zinc-900 leading-none text-black">{new Date(voucherData.checkInTime!).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}</p></div></div>
                    <div className="flex flex-col flex-grow"><div className="grid grid-cols-12 gap-6 items-start mb-8"><div className="col-span-3 border-l-[6px] border-black pl-4 pt-1 text-left"><p className="text-[11px] font-black text-zinc-500 uppercase tracking-widest mb-1">PARKING LOT</p><p className="text-7xl font-black oswald leading-none tracking-tighter text-black">{voucherData.id}</p></div><div className="col-span-9 flex flex-col items-center justify-center space-y-6 py-4 bg-zinc-50 rounded-[2rem] border border-zinc-100 shadow-inner"><div className="text-center w-full px-6"><p className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.3em] mb-2">COMPANY ENTITY</p><p className="text-5xl font-black leading-none break-words uppercase tracking-tighter border-b-2 border-zinc-200 pb-4 inline-block w-full text-black">{voucherData.companyName}</p></div><div className="flex gap-12 text-center"><div className="px-6"><p className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.3em] mb-1">TRUCK #</p><p className="text-5xl font-black oswald leading-none text-black">{voucherData.truckNumber}</p></div><div className="px-6 border-l border-zinc-200"><p className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.3em] mb-1">TRAILER #</p><p className="text-5xl font-black oswald leading-none text-zinc-500">{voucherData.trailerNumber || 'N/A'}</p></div></div></div></div><div className="bg-black text-white p-8 rounded-[2rem] shadow-xl flex justify-between items-center mt-auto mb-4 print:bg-white print:text-black print:border-[6px] print:border-black"><div className="text-left"><p className="text-[12px] font-black uppercase tracking-[0.5em] mb-2 text-zinc-500 print:text-black">VALIDITY / EXPIRATION</p><p className="text-7xl font-black oswald italic uppercase leading-none tracking-tighter text-white print:text-black">{calculateExpiryString(voucherData.checkInTime, voucherData.stayDays!)}</p></div><div className="text-right border-l-4 border-white/20 pl-8 print:border-black"><p className="text-xl font-black tracking-widest text-amber-500 italic uppercase leading-none mb-2 print:text-black">CHECK-OUT BY</p><p className="text-4xl font-black oswald text-white leading-none print:text-black">3:00 PM</p></div></div></div>
                    <div className="mt-4 pt-4 border-t-[6px] border-black text-left relative"><div className="bg-zinc-50 p-6 rounded-[2rem] border-2 border-zinc-200 z-10 relative print:bg-white print:border-black"><p className="text-black font-black text-lg tracking-tighter uppercase mb-2 border-b-2 border-black/10 pb-1">NOTICE FOR DRIVERS:</p><p className="text-[10px] leading-relaxed text-zinc-700 font-bold uppercase italic text-justify">NOTE: The driver must always stay with their respective vehicle. Stockmen's Truckstop establishment is not liable to drivers for any loss of property, damage to the property or vehicle, and/or any theft of property. All drivers remain responsible for their own vehicle and own vehicle belongings while on the premises. Please be advised to leave the parking lot after expiry of the Voucher's validity. Failure to do so may result in towing your vehicle.</p></div><div className="absolute -bottom-2 right-4 w-64 h-32 opacity-10 pointer-events-none z-0 print-visible"><img src={VOUCHER_BOTTOM_GRAPHIC} className="w-full h-full object-contain" alt="" /></div></div>
                </div>
                {isVoucherSidePanel && previewExtraDays > 0 && <p className="mt-6 text-center text-lg font-black uppercase tracking-widest text-amber-600 print-hide">PREVIEW ONLY - press "Update Info / Extend Stay" to save</p>}
                <div className="flex gap-4 mt-8 print-hide relative z-20"><button onClick={handlePrint} disabled={isVoucherSidePanel && previewExtraDays > 0} className="disabled:opacity-30 disabled:cursor-not-allowed flex-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black py-6 rounded-[2rem] uppercase tracking-[0.2em] text-xl transition-all flex items-center justify-center gap-4 shadow-2xl hover:shadow-emerald-500/30 hover:-translate-y-1 active:translate-y-0 cursor-pointer"><svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>Commit to Print</button>{!isVoucherSidePanel && <button onClick={() => setVoucherData(null)} className="flex-1 border-[4px] border-black font-black py-6 rounded-[2rem] uppercase tracking-[0.2em] text-xl hover:bg-zinc-100 transition-all active:scale-95 text-black">Discard</button>}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// Error Boundary Wrap
const App = () => (
  <ErrorBoundary>
    <AppContent />
  </ErrorBoundary>
);

export default App;