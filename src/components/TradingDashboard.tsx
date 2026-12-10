import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, TextInput, ScrollView, SafeAreaView, Platform, StatusBar, Linking, Modal, Dimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage'; // คงไว้: ระบบจัดการความจำเครื่อง
import { checkSubscriptionStatus, SubscriptionStatus } from '../services/subscription/tracking';
let BannerAd: any = null;
let BannerAdSize: any = null;
let TestIds: any = null;

if (Platform.OS !== 'web') {
  try {
    const ads = require('react-native-google-mobile-ads');
    BannerAd = ads.BannerAd;
    BannerAdSize = ads.BannerAdSize;
    TestIds = ads.TestIds;
    if (ads.default) {
      ads.default().initialize().catch(() => {});
    }
  } catch (e) {
    // ข้ามการโหลดโฆษณาอัตโนมัติเมื่อรันบน Expo Go
  }
}


const { width: screenWidth } = Dimensions.get('window');

export default function StocktradePro() {
  const [selectedSymbol, setSelectedSymbol] = useState('NASDAQ:AAPL');
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  
  // โค้ดใหม่ที่สอดแทรก: ระบบ Modal เลือกโบรกเกอร์
  const [brokerModalVisible, setBrokerModalVisible] = useState(false);
  const [selectedBroker, setSelectedBroker] = useState<string | null>(null);

  // คงไว้: State สำหรับผูกกับกล่องข้อความ Journal
  const [entry, setEntry] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    checkSubscriptionStatus('user_phol_001').then((status) => {
      setSubStatus(status);
    });
    loadSavedData(selectedSymbol);
    checkBrokerStatus(); // ตรวจสอบสถานะโบรกเกอร์เมื่อแอปเปิด
    loadTradeHistory();
  }, [selectedSymbol]);

  // ฟังก์ชันสอดแทรก: เช็กว่าเคยเลือกโบรกเกอร์หรือยัง
  const checkBrokerStatus = async () => {
    const broker = await AsyncStorage.getItem('user_broker');
    if (!broker) {
      setBrokerModalVisible(true);
    } else {
      setSelectedBroker(broker);
    }
  };

  // ฟังก์ชันสอดแทรก: บันทึกโบรกเกอร์ที่เลือก
  const handleSelectBroker = async (name: string) => {
    await AsyncStorage.setItem('user_broker', name);
    setSelectedBroker(name);
    setBrokerModalVisible(false);
    alert(`ยินดีด้วย! คุณได้เลือก ${name} เป็นโหมดจำลองเรียบร้อยครับ`);
  };

  const saveJournalEntry = async () => {
    const data = { entry, stopLoss, note };
    try {
      await AsyncStorage.setItem(`journal_${selectedSymbol}`, JSON.stringify(data));
      await appendTradeToHistory();
      alert(`บันทึกแผนเทรดของ ${cleanSymbolName(selectedSymbol)} เรียบร้อยครับ!`);
    } catch (e) {
      alert('บันทึกข้อมูลล้มเหลวครับ');
    }
  };

  const loadSavedData = async (symbol: string) => {
    try {
      const saved = await AsyncStorage.getItem(`journal_${symbol}`);
      if (saved) {
        const { entry, stopLoss, note } = JSON.parse(saved);
        setEntry(entry);
        setStopLoss(stopLoss);
        setNote(note);
      } else {
        setEntry('');
        setStopLoss('');
        setNote('');
      }
    } catch (e) {
      console.error('โหลดข้อมูลผิดพลาด:', e);
    }
  };

  // --- AUTO_RR_CALCULATOR ---

  // คำนวณ Risk ต่อหน่วยและ Target อ้างอิง (1:2 Risk/Reward) จาก Entry และ Stop Loss
  const _entryNum = parseFloat(entry);
  const _slNum = parseFloat(stopLoss);
  const _hasValidRR =
    !Number.isNaN(_entryNum) &&
    !Number.isNaN(_slNum) &&
    _entryNum > 0 &&
    _slNum > 0 &&
    _entryNum !== _slNum;
  const _riskPerUnit = _hasValidRR ? Math.abs(_entryNum - _slNum) : 0;
  const _riskPct = _hasValidRR ? (_riskPerUnit / _entryNum) * 100 : 0;
  const _suggestTp = _hasValidRR
    ? _entryNum > _slNum
      ? _entryNum + _riskPerUnit * 2
      : Math.max(0, _entryNum - _riskPerUnit * 2)
    : 0;

// --- AUTO_PNL_TRACKER ---
  const [exitPrice, setExitPrice] = useState('');
  const [positionQty, setPositionQty] = useState('10');
  const [lastTradePnl, setLastTradePnl] = useState<{
    symbol: string;
    entry: number;
    exit: number;
    qty: number;
    pnl: number;
    pnlPct: number;
    side: 'LONG' | 'SHORT';
    timestamp: string;
  } | null>(null);

  // AUTO_RESET_PNL_ON_SYMBOL_CHANGE
  useEffect(() => {
    setEntry('');
    setExitPrice('');
  }, [selectedSymbol]);

  const _pEntry = parseFloat(entry);
  const _pExit = parseFloat(exitPrice);
  const _pQty = parseFloat(positionQty);
  const _hasPnlInputs =
    !Number.isNaN(_pEntry) &&
    !Number.isNaN(_pExit) &&
    !Number.isNaN(_pQty) &&
    _pEntry > 0 &&
    _pExit > 0 &&
    _pQty > 0;

  const _liveSimPnl = _hasPnlInputs ? (_pExit - _pEntry) * _pQty : 0;
  const _liveSimPnlPct = _hasPnlInputs ? ((_pExit - _pEntry) / _pEntry) * 100 : 0;

  const handleRecordSimulatedTrade = async () => {
    if (!_hasPnlInputs) {
      alert('กรุณากรอก Entry, ราคาปิด/ออกจำลอง และจำนวนหน่วยให้ถูกต้องก่อนครับ');
      return;
    }
    const pnlVal = (_pExit - _pEntry) * _pQty;
    const pnlPctVal = ((_pExit - _pEntry) / _pEntry) * 100;
    const record = {
      symbol: selectedSymbol,
      entry: _pEntry,
      exit: _pExit,
      qty: _pQty,
      pnl: pnlVal,
      pnlPct: pnlPctVal,
      side: _pExit >= _pEntry ? ('LONG' as const) : ('SHORT' as const),
      timestamp: new Date().toLocaleTimeString('th-TH'),
    };
    setLastTradePnl(record);
    try {
      await AsyncStorage.setItem(`last_pnl_${selectedSymbol}`, JSON.stringify(record));
    } catch (e) {
      console.error('บันทึกผลกำไรขาดทุนจำลองไม่สำเร็จ:', e);
    }
  };

const cleanSymbolName = (symbol: string) => {
    return symbol.includes(':') ? symbol.split(':')[1] : symbol;
  };

  // คงไว้: รายชื่อหุ้นระดับโลกครบถ้วนตามสั่ง
  const watchList = [
  { name: 'AAPL', value: 'NASDAQ:AAPL' },
  { name: 'TSLA', value: 'NASDAQ:TSLA' },
  { name: 'NVDA', value: 'NASDAQ:NVDA' },
  { name: 'GOLD', value: 'OANDA:XAUUSD' },
  { name: 'BTC', value: 'BINANCE:BTCUSDT' },
  { name: 'ETH', value: 'BINANCE:ETHUSDT' },
  { name: 'SOL', value: 'BINANCE:SOLUSDT' },
  { name: 'SPY', value: 'AMEX:SPY' },
  { name: 'GOOGL', value: 'NASDAQ:GOOGL' },
  { name: 'MSFT', value: 'NASDAQ:MSFT' },
  { name: 'META', value: 'NASDAQ:META' },
];

  // คงไว้: ข้อมูลข่าวสาร MockNews ชุดเดิมทั้งหมด
  const getMockNews = (symbol: string) => {
    const name = cleanSymbolName(symbol);
    return [
      { id: '1', title: `วิเคราะห์แนวโน้มราคา ${name} ล่าสุดหลังตลาดปิด`, source: 'Bloomberg', time: '10 นาทีที่แล้ว', url: 'https://www.bloomberg.com' },
      { id: '2', title: `จับตาแรงซื้อขายบิ๊กล็อตในสินทรัพย์ ${name} วันนี้`, source: 'Reuters', time: '1 ชม. ที่แล้ว', url: 'https://www.reuters.com' },
      { id: '3', title: `ข่าวเด่นข่าวด่วนที่มีผลกระทบต่อจิตวิทยาการเทรด ${name}`, source: 'MarketWatch', time: '2 ชม. ที่แล้ว', url: 'https://www.marketwatch.com' },
    ];
  };

  const handleOpenNews = (url: string) => {
    Linking.openURL(url).catch((err) => alert('ไม่สามารถเปิดลิงก์ข่าวได้ครับ: ' + err));
  };

  const tradingViewHtml = `
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
        <style>
          body, html { margin: 0; padding: 0; width: 100%; height: 100%; background-color: #0f172a; }
        </style>
      </head>
      <body>
        <iframe 
          src="https://s.tradingview.com/widgetembed/?frameElementId=tradingview_chart&symbol=${selectedSymbol}&interval=D&theme=dark"
          width="100%" height="100%" frameborder="0" allowfullscreen>
        </iframe>
      </body>
    </html>
  `;

  // --- AUTO_HISTORY_TRACKER ---
  interface TradeRecord {
    id: string;
    symbol: string;
    side: 'LONG' | 'SHORT';
    entry: number;
    stopLoss: number;
    exit: number;
    qty: number;
    pnl: number;
    result: 'WIN' | 'LOSS' | 'OPEN';
    note: string;
    timestamp: string;
  }
  const [tradeHistory, setTradeHistory] = useState<TradeRecord[]>([]);

  const loadTradeHistory = async () => {
    try {
      const raw = await AsyncStorage.getItem('trade_history_v1');
      if (raw) setTradeHistory(JSON.parse(raw));
    } catch (e) {
      console.error('Load history error:', e);
    }
  };

  const appendTradeToHistory = async () => {
    const eNum = parseFloat(entry) || 0;
    const slNum = parseFloat(stopLoss) || 0;
    const exNum = parseFloat(exitPrice) || 0;
    const qtyNum = parseFloat(positionQty) || 1;
    if (eNum <= 0) return;
    const side: 'LONG' | 'SHORT' = slNum > eNum ? 'SHORT' : 'LONG';
    const riskPerUnit = slNum > 0 ? Math.abs(eNum - slNum) : eNum * 0.01;
    let result: 'WIN' | 'LOSS' | 'OPEN' = 'OPEN';
    let pnl = 0;
    if (exNum > 0) {
      pnl = side === 'LONG' ? (exNum - eNum) * qtyNum : (eNum - exNum) * qtyNum;
      result = pnl >= 0 ? 'WIN' : 'LOSS';
    }
    const newRecord: TradeRecord = {
      id: Date.now().toString(),
      symbol: cleanSymbolName(selectedSymbol),
      side,
      entry: eNum,
      stopLoss: slNum,
      exit: exNum > 0 ? exNum : Number((side === 'LONG' ? eNum + riskPerUnit * 2 : Math.max(0, eNum - riskPerUnit * 2)).toFixed(2)),
      qty: qtyNum,
      pnl: Number(pnl.toFixed(2)),
      result,
      note: note || '-',
      timestamp: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.',
    };
    const updated = [newRecord, ...tradeHistory];
    setTradeHistory(updated);
    await AsyncStorage.setItem('trade_history_v1', JSON.stringify(updated));
  };

  const markTradeResult = async (id: string, outcome: 'WIN' | 'LOSS') => {
    const updated = tradeHistory.map((item) => {
      if (item.id !== id) return item;
      const riskUnit = item.stopLoss > 0 ? Math.abs(item.entry - item.stopLoss) : item.entry * 0.01;
      const calcPnl = outcome === 'WIN' ? riskUnit * 2 * item.qty : -riskUnit * item.qty;
      return { ...item, result: outcome, pnl: Number(calcPnl.toFixed(2)) };
    });
    setTradeHistory(updated);
    await AsyncStorage.setItem('trade_history_v1', JSON.stringify(updated));
  };

  const deleteTradeHistory = async (id: string) => {
    const updated = tradeHistory.filter((item) => item.id !== id);
    setTradeHistory(updated);
    await AsyncStorage.setItem('trade_history_v1', JSON.stringify(updated));
  };

  const closedTrades = tradeHistory.filter((t) => t.result === 'WIN' || t.result === 'LOSS');
  const winTrades = closedTrades.filter((t) => t.result === 'WIN');
  const winRatePct = closedTrades.length > 0 ? Math.round((winTrades.length / closedTrades.length) * 100) : 0;
  const totalHistoryPnl = closedTrades.reduce((acc, t) => acc + t.pnl, 0);

  // --- AUTO_PORTFOLIO_CALC ---
  const [baseBalance, setBaseBalance] = useState<number>(10000);
  const [riskPercent, setRiskPercent] = useState<string>('1');

  useEffect(() => {
    const loadPaperBalance = async () => {
      try {
        const savedBal = await AsyncStorage.getItem('paper_base_balance_v1');
        if (savedBal) setBaseBalance(parseFloat(savedBal) || 10000);
      } catch (e) {
        console.error('Load balance error:', e);
      }
    };
    loadPaperBalance();
  }, []);

  const updateBaseBalance = async (newBal: number) => {
    setBaseBalance(newBal);
    await AsyncStorage.setItem('paper_base_balance_v1', String(newBal));
  };

  const currentEquity = Math.max(0, baseBalance + totalHistoryPnl);
  const riskPctNum = parseFloat(riskPercent) || 0;
  const riskDollar = currentEquity * (riskPctNum / 100);
  const entryFloat = parseFloat(entry) || 0;
  const slFloat = parseFloat(stopLoss) || 0;
  const slDiff = entryFloat > 0 && slFloat > 0 ? Math.abs(entryFloat - slFloat) : 0;
  const calcQty = slDiff > 0 ? riskDollar / slDiff : 0;
  const formattedQty = calcQty >= 1 ? calcQty.toFixed(2) : calcQty > 0 ? calcQty.toFixed(4) : '0';
  const orderNotional = calcQty * entryFloat;

  // --- AUTO_ABOUT_MODAL ---
  const [aboutModalVisible, setAboutModalVisible] = useState<boolean>(false);
  const [activeInfoTab, setActiveInfoTab] = useState<'HOME' | 'ABOUT' | 'DEV'>('ABOUT');

  const openInfoModal = (tab: 'HOME' | 'ABOUT' | 'DEV') => {
    setActiveInfoTab(tab);
    setAboutModalVisible(true);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        
        {/* ================= ส่วนบน: กราฟ TRADINGVIEW + แถบสลับหุ้น ================= */}
        <View style={styles.chartContainer}>
          <View style={styles.topBar}>
            <Text style={styles.barText}>สลับกราฟ:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.watchListScroll}>
              {watchList.map((item) => (
                <TouchableOpacity
                  key={item.value}
                  onPress={() => setSelectedSymbol(item.value)}
                  style={[
                    styles.button,
                    selectedSymbol === item.value ? styles.activeButton : styles.inactiveButton
                  ]}
                >
                  <Text style={selectedSymbol === item.value ? styles.activeButtonText : styles.inactiveButtonText}>
                    {item.name}
                  </Text>
                </TouchableOpacity>
              ))}
                  </ScrollView>
          </View>

          <View style={styles.webViewWrapper}>
            <WebView
              originWhitelist={['*']}
              source={{ html: tradingViewHtml }}
              style={{ backgroundColor: '#0f172a' }}
            />
          </View>
        </View>

        {/* ================= ส่วนล่าง: TRADE JOURNAL + ข่าวหุ้นเดิมครบถ้วน ================= */}
        <View style={styles.journalWrapper}>
          
          <View style={styles.headerRow}>
            {/* โค้ดใหม่สอดแทรก: แสดงโบรกเกอร์ข้างหัวข้อ หรือกดเปิดซ้ำเพื่อเปลี่ยนได้ */}
            <TouchableOpacity onPress={() => setBrokerModalVisible(true)}>
              <Text style={styles.journalTitle}>📝 JOURNAL ({selectedBroker || 'โหมดจำลอง (ยังไม่เลือกพอร์ต)'})</Text>
            </TouchableOpacity>
            
            {/* คงไว้: ปุ่ม Premium สีเหลืองตามเดิมเป๊ะ */}
            {!subStatus?.isActive ? (
              <TouchableOpacity style={styles.premiumBtn} onPress={() => setModalVisible(true)}>
                <Text style={styles.premiumBtnText}>🚀 อัปเกรด Premium</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>Premium ${subStatus.planPrice}/mo</Text>
              </View>
            )}
          </View>
          
          <ScrollView style={styles.journalScroll} contentContainerStyle={styles.journalContent}>
            
            <View style={styles.formBox}>
              <View style={styles.row}>
                <View style={styles.flex1}>
                  <Text style={styles.label}>หุ้นปัจจุบัน</Text>
                  <View style={styles.symbolDisplay}>
                    <Text style={styles.symbolText}>{cleanSymbolName(selectedSymbol)}</Text>
                  </View>
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.label}>Entry</Text>
                  <TextInput 
                    value={entry} 
                    onChangeText={setEntry} 
                    placeholder="0.00" 
                    placeholderTextColor="#475569" 
                    style={styles.input} 
                    keyboardType="numeric" 
                  />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.label}>Stop Loss</Text>
                  <TextInput 
                    value={stopLoss} 
                    onChangeText={setStopLoss} 
                    placeholder="0.00" 
                    placeholderTextColor="#475569" 
                    style={styles.input} 
                    keyboardType="numeric" 
                  />
                </View>
              </View>

              <View>
                <Text style={styles.label}>บันทึกแผนและเหตุผลการเข้าเทรด
        {/* --- AUTO_PORTFOLIO_UI --- */}
        <View style={{ backgroundColor: '#0f172a', borderRadius: 12, padding: 14, marginTop: 12, borderWidth: 1, borderColor: '#1e293b' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ color: '#38bdf8', fontSize: 14, fontWeight: 'bold', flexShrink: 1, marginRight: 6 }}>
              💼 พอร์ตจำลอง & คำนวณขนาดไม้
            </Text>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {[1000, 10000, 50000].map((preset) => (
                <TouchableOpacity
                  key={preset}
                  onPress={() => updateBaseBalance(preset)}
                  style={{
                    backgroundColor: baseBalance === preset ? '#0284c7' : '#1e293b',
                    paddingVertical: 3,
                    paddingHorizontal: 7,
                    borderRadius: 6,
                  }}
                >
                  <Text style={{ color: '#f8fafc', fontSize: 10, fontWeight: 'bold' }}>
                    ${preset >= 1000 ? `${preset / 1000}K` : preset}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#1e293b', borderRadius: 10, padding: 10, marginBottom: 10 }}>
            <View>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>ยอดพอร์ตจำลองปัจจุบัน</Text>
              <Text style={{ color: '#10b981', fontSize: 18, fontWeight: 'bold' }}>
                ${currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>เงินต้นตั้งต้น</Text>
              <Text style={{ color: '#cbd5e1', fontSize: 13, fontWeight: '600', marginTop: 3 }}>
                ${baseBalance.toLocaleString('en-US')}
              </Text>
            </View>
          </View>

          <Text style={{ color: '#cbd5e1', fontSize: 12, marginBottom: 6 }}>
            ความเสี่ยงต่อไม้ (% Risk): ยอมเสียได้สูงสุด <Text style={{ color: '#f59e0b', fontWeight: 'bold' }}>${riskDollar.toFixed(2)}</Text>
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            {['0.5', '1', '2', '5'].map((pct) => (
              <TouchableOpacity
                key={pct}
                onPress={() => setRiskPercent(pct)}
                style={{
                  backgroundColor: riskPercent === pct ? '#0284c7' : '#1e293b',
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: riskPercent === pct ? '#38bdf8' : '#334155',
                }}
              >
                <Text style={{ color: '#f8fafc', fontSize: 12, fontWeight: 'bold' }}>{pct}%</Text>
              </TouchableOpacity>
            ))}
            <TextInput
              value={riskPercent}
              onChangeText={setRiskPercent}
              keyboardType="numeric"
              placeholder="%"
              placeholderTextColor="#64748b"
              style={{
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                borderRadius: 6,
                paddingHorizontal: 10,
                paddingVertical: 5,
                width: 55,
                textAlign: 'center',
                borderWidth: 1,
                borderColor: '#334155',
                fontSize: 12,
              }}
            />
          </View>

          <View style={{ backgroundColor: '#1e293b', borderRadius: 8, padding: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>ขนาดไม้ที่แนะนำ (Position Size)</Text>
              {calcQty > 0 ? (
                <>
                  <Text style={{ color: '#38bdf8', fontSize: 16, fontWeight: 'bold' }}>
                    {formattedQty} หน่วย
                  </Text>
                  <Text style={{ color: '#64748b', fontSize: 10 }}>
                    มูลค่าไม้รวม ~${orderNotional.toFixed(2)} (ระยะ SL: {slDiff.toFixed(2)})
                  </Text>
                </>
              ) : (
                <Text style={{ color: '#64748b', fontSize: 11, marginTop: 2 }}>
                  กรอกราคา Entry และ Stop Loss เพื่อคำนวณขนาดไม้
                </Text>
              )}
            </View>
            {calcQty > 0 && (
              <TouchableOpacity
                onPress={() => {
                  setPositionQty(formattedQty);
                  alert(`ตั้งค่าจำนวนไม้เป็น ${formattedQty} หน่วยเรียบร้อยครับ!`);
                }}
                style={{ backgroundColor: '#10b981', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 }}
              >
                <Text style={{ color: '#022c22', fontSize: 11, fontWeight: 'bold' }}>ใช้ขนาดไม้นี้</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

      {/* --- AUTO_RR_UI --- */}
      {_hasValidRR && (
        <View style={{ backgroundColor: '#111827', borderColor: '#334155', borderWidth: 1, borderRadius: 10, padding: 12, marginVertical: 8 }}>
          <Text style={{ color: '#FBBF24', fontWeight: '700', marginBottom: 4 }}>
            คำนวณ Risk / Reward (โหมดจำลอง 1:2)
          </Text>
          <Text style={{ color: '#E2E8F0', fontSize: 13 }}>
            ความเสี่ยงต่อหน่วย: {_riskPerUnit.toFixed(2)} ({_riskPct.toFixed(2)}%)
          </Text>
          <Text style={{ color: '#34D399', fontSize: 13 }}>
            เป้าทำกำไรแนะนำ (1:2 R:R): {_suggestTp.toFixed(2)}
          </Text>
        </View>
      )}
</Text>
                <TextInput 
                  value={note}
                  onChangeText={setNote}
                  placeholder={`พิมพ์โน้ตวิเคราะห์หุ้น ${cleanSymbolName(selectedSymbol)} ...`} 
                  placeholderTextColor="#475569" 
                  style={[styles.input, styles.textArea]} 
                  multiline 
                  numberOfLines={2} 
                />
              </View>

              <TouchableOpacity 
                style={styles.saveButton}
                onPress={saveJournalEntry}
              >
                <Text style={styles.saveButtonText}>บันทึกคำสั่งเทรดจำลองลงคลัง</Text>
              </TouchableOpacity>
        {/* --- AUTO_HISTORY_UI --- */}
        <View style={{ backgroundColor: '#0f172a', borderRadius: 12, padding: 14, marginTop: 14, borderWidth: 1, borderColor: '#1e293b' }}>
          <Text style={{ color: '#38bdf8', fontSize: 15, fontWeight: 'bold', marginBottom: 10 }}>
            📊 สถิติการเทรดจำลอง & Win Rate
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#1e293b', borderRadius: 10, padding: 12, marginBottom: 12 }}>
            <View style={{ alignItems: 'center', flex: 1 }}>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>Win Rate</Text>
              <Text style={{ color: winRatePct >= 50 ? '#10b981' : '#f59e0b', fontSize: 18, fontWeight: 'bold' }}>
                {winRatePct}%
              </Text>
            </View>
            <View style={{ alignItems: 'center', flex: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#334155' }}>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>ชนะ / แพ้</Text>
              <Text style={{ color: '#f8fafc', fontSize: 16, fontWeight: 'bold' }}>
                {winTrades.length}W / {closedTrades.length - winTrades.length}L
              </Text>
            </View>
            <View style={{ alignItems: 'center', flex: 1 }}>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>กำไรสะสมจำลอง</Text>
              <Text style={{ color: totalHistoryPnl >= 0 ? '#10b981' : '#ef4444', fontSize: 16, fontWeight: 'bold' }}>
                {totalHistoryPnl >= 0 ? '+' : ''}${totalHistoryPnl.toFixed(2)}
              </Text>
            </View>
          </View>

          <Text style={{ color: '#cbd5e1', fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
            ประวัติการบันทึกเทรด ({tradeHistory.length} รายการ)
          </Text>
          {tradeHistory.length === 0 ? (
            <Text style={{ color: '#64748b', fontSize: 12, textAlign: 'center', paddingVertical: 10 }}>
              ยังไม่มีรายการบันทึก กรอกจุดเข้าและกดบันทึกด้านบนเพื่อเริ่มเก็บสถิติ
            </Text>
          ) : (
            tradeHistory.slice(0, 10).map((item) => (
              <View key={item.id} style={{ backgroundColor: '#1e293b', borderRadius: 8, padding: 10, marginBottom: 8, borderLeftWidth: 3, borderLeftColor: item.result === 'WIN' ? '#10b981' : item.result === 'LOSS' ? '#ef4444' : '#38bdf8' }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: '#f8fafc', fontWeight: 'bold', fontSize: 13 }}>
                    {item.symbol} ({item.side}) • {item.timestamp}
                  </Text>
                  <Text style={{ color: item.result === 'WIN' ? '#10b981' : item.result === 'LOSS' ? '#ef4444' : '#38bdf8', fontWeight: 'bold', fontSize: 12 }}>
                    {item.result === 'OPEN' ? 'รอปิดผล' : `${item.pnl >= 0 ? '+' : ''}$${item.pnl}`}
                  </Text>
                </View>
                <Text style={{ color: '#94a3b8', fontSize: 11, marginTop: 4 }}>
                  Entry: {item.entry} | SL: {item.stopLoss || '-'} | TP: {item.exit}
                </Text>
                {item.note !== '-' && (
                  <Text style={{ color: '#cbd5e1', fontSize: 11, marginTop: 2 }}>โน้ต: {item.note}</Text>
                )}
                <View style={{ flexDirection: 'row', marginTop: 8, gap: 6 }}>
                  <TouchableOpacity onPress={() => markTradeResult(item.id, 'WIN')} style={{ backgroundColor: '#065f46', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 }}>
                    <Text style={{ color: '#34d399', fontSize: 11, fontWeight: 'bold' }}>✓ ชนะ (+2R)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => markTradeResult(item.id, 'LOSS')} style={{ backgroundColor: '#7f1d1d', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 }}>
                    <Text style={{ color: '#f87171', fontSize: 11, fontWeight: 'bold' }}>✕ แพ้ (-1R)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => deleteTradeHistory(item.id)} style={{ backgroundColor: '#334155', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6, marginLeft: 'auto' }}>
                    <Text style={{ color: '#cbd5e1', fontSize: 11 }}>ลบ</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>

        {/* --- AUTO_ABOUT_UI --- */}
        <View style={{ backgroundColor: '#0f172a', borderRadius: 12, padding: 12, marginTop: 14, borderWidth: 1, borderColor: '#1e293b' }}>
          <Text style={{ color: '#94a3b8', fontSize: 11, marginBottom: 8, textAlign: 'center' }}>
            ข้อมูลระบบจำลองการเทรด & ผู้พัฒนา
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
            <TouchableOpacity
              onPress={() => openInfoModal('HOME')}
              style={{ flex: 1, backgroundColor: '#1e293b', paddingVertical: 8, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#334155' }}
            >
              <Text style={{ color: '#38bdf8', fontSize: 12, fontWeight: 'bold' }}>🏠 ภาพรวม</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => openInfoModal('ABOUT')}
              style={{ flex: 1, backgroundColor: '#1e293b', paddingVertical: 8, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#334155' }}
            >
              <Text style={{ color: '#38bdf8', fontSize: 12, fontWeight: 'bold' }}>ℹ️ เกี่ยวกับแอป</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => openInfoModal('DEV')}
              style={{ flex: 1, backgroundColor: '#1e293b', paddingVertical: 8, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#334155' }}
            >
              <Text style={{ color: '#10b981', fontSize: 12, fontWeight: 'bold' }}>👨‍💻 ผู้พัฒนา</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Modal
          visible={aboutModalVisible}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setAboutModalVisible(false)}
        >
          <View style={{ flex: 1, backgroundColor: 'rgba(2, 6, 23, 0.85)', justifyContent: 'center', padding: 18 }}>
            <View style={{ backgroundColor: '#0f172a', borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#38bdf8' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ color: '#38bdf8', fontSize: 17, fontWeight: 'bold' }}>
                  Stocktrade Pro • v1.1.2
                </Text>
                <TouchableOpacity
                  onPress={() => setAboutModalVisible(false)}
                  style={{ backgroundColor: '#1e293b', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}
                >
                  <Text style={{ color: '#f8fafc', fontSize: 13, fontWeight: 'bold' }}>✕</Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
                {[
                  { key: 'HOME', label: '🏠 ภาพรวม' },
                  { key: 'ABOUT', label: 'ℹ️ เกี่ยวกับแอป' },
                  { key: 'DEV', label: '👨‍💻 ผู้พัฒนา' },
                ].map((tab) => (
                  <TouchableOpacity
                    key={tab.key}
                    onPress={() => setActiveInfoTab(tab.key as 'HOME' | 'ABOUT' | 'DEV')}
                    style={{
                      flex: 1,
                      backgroundColor: activeInfoTab === tab.key ? '#0284c7' : '#1e293b',
                      paddingVertical: 7,
                      borderRadius: 8,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: 'bold' }}>{tab.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {activeInfoTab === 'HOME' && (
                <View style={{ backgroundColor: '#1e293b', borderRadius: 10, padding: 12 }}>
                  <Text style={{ color: '#f8fafc', fontSize: 13, fontWeight: 'bold', marginBottom: 6 }}>
                    เครื่องมือฝึกฝนและวางแผนการเทรดครบวงจร
                  </Text>
                  <Text style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 19 }}>
                    • กราฟราคาสินทรัพย์ระดับโลก (หุ้นสหรัฐฯ, ทองคำ, คริปโต){"\n"}
                    • ระบบคำนวณพอร์ตจำลองและขนาดไม้ตามความเสี่ยง (% Risk){"\n"}
                    • คำนวณจุดทำกำไร Risk/Reward (1:2) อัตโนมัติ{"\n"}
                    • บันทึกประวัติการเทรดและสรุปสถิติ Win Rate ในเครื่อง
                  </Text>
                </View>
              )}

              {activeInfoTab === 'ABOUT' && (
                <View style={{ backgroundColor: '#1e293b', borderRadius: 10, padding: 12 }}>
                  <Text style={{ color: '#f59e0b', fontSize: 13, fontWeight: 'bold', marginBottom: 6 }}>
                    ⚠️ คำชี้แจงความเสี่ยง (Paper Trading Disclaimer)
                  </Text>
                  <Text style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 19 }}>
                    แอปพลิเคชัน Stocktrade Pro พัฒนาขึ้นเพื่อเป็นเครื่องมือจำลองการเทรด (Simulated / Paper Trading) และการบันทึกสถิติส่วนบุคคลเพื่อการศึกษาเท่านั้น{"\n\n"}
                    • ไม่มีการรับฝากเงินจริง หรือส่งคำสั่งซื้อขายในตลาดจริง{"\n"}
                    • ข้อมูลการคำนวณและข่าวสารไม่ใช่คำแนะนำในการลงทุน{"\n"}
                    • ข้อมูลพอร์ตและประวัติเทรดทั้งหมดจัดเก็บในเครื่องของผู้ใช้เอง
                  </Text>
                </View>
              )}

              {activeInfoTab === 'DEV' && (
                <View style={{ backgroundColor: '#1e293b', borderRadius: 10, padding: 12 }}>
                  <Text style={{ color: '#10b981', fontSize: 14, fontWeight: 'bold', marginBottom: 4 }}>
                    Maestro-Bridge.12
                  </Text>
                  <Text style={{ color: '#94a3b8', fontSize: 12, marginBottom: 10 }}>
                    Independent Mobile & Trading Tools Developer
                  </Text>
                  <Text style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 18, marginBottom: 12 }}>
                    พัฒนาและออกแบบระบบวิเคราะห์กราฟจำลอง เพื่อช่วยให้เทรดเดอร์ฝึกวินัยการบริหารความเสี่ยงก่อนลงสนามจริง
                  </Text>
                  <TouchableOpacity
                    onPress={() => Linking.openURL('mailto:bebbel6991@gmail.com')}
                    style={{ backgroundColor: '#0284c7', paddingVertical: 9, borderRadius: 8, alignItems: 'center' }}
                  >
                    <Text style={{ color: '#f8fafc', fontSize: 12, fontWeight: 'bold' }}>
                      ✉️ ติดต่อผู้พัฒนา: bebbel6991@gmail.com
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <TouchableOpacity
                onPress={() => setAboutModalVisible(false)}
                style={{ backgroundColor: '#334155', paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 14 }}
              >
                <Text style={{ color: '#f8fafc', fontSize: 13, fontWeight: 'bold' }}>ปิดหน้าต่าง</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

      {/* --- AUTO_ADMOB_BANNER --- */}
      <View style={{ alignItems: 'center', marginVertical: 12 }}>
       {BannerAd &&
 <BannerAd 
          unitId={__DEV__ ? TestIds.BANNER : 'ca-app-pub-3793783837191749/4248953221'}
          size={BannerAdSize?.BANNER || 'BANNER'}
          onAdFailedToLoad={() => {}}
        />
     }
      </View>

      {/* --- AUTO_PNL_UI --- */}
      <View style={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderWidth: 1, borderRadius: 12, padding: 12, marginVertical: 10 }}>
        <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '700', marginBottom: 8 }}>
          จำลองปิดสถานะและดูผลกำไรขาดทุน (Simulated P&L)
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#CBD5E1', fontSize: 11, marginBottom: 4 }}>ราคาเข้า (Entry)</Text>
            <TextInput
              value={entry}
              onChangeText={setEntry}
              placeholder="0.00"
              placeholderTextColor="#64748B"
              keyboardType="numeric"
              style={{ backgroundColor: '#1e293b', color: '#fff', borderRadius: 8, padding: 8 }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#CBD5E1', fontSize: 11, marginBottom: 4 }}>ราคาออก/ปิดจำลอง</Text>
            <TextInput
              value={exitPrice}
              onChangeText={setExitPrice}
              placeholder="0.00"
              placeholderTextColor="#64748B"
              keyboardType="numeric"
              style={{ backgroundColor: '#1e293b', color: '#fff', borderRadius: 8, padding: 8 }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#CBD5E1', fontSize: 11, marginBottom: 4 }}>จำนวนหน่วย</Text>
            <TextInput
              value={positionQty}
              onChangeText={setPositionQty}
              placeholder="10"
              placeholderTextColor="#64748B"
              keyboardType="numeric"
              style={{ backgroundColor: '#1e293b', color: '#fff', borderRadius: 8, padding: 8 }}
            />
          </View>
        </View>

        {_hasPnlInputs && (
          <Text style={{ color: _liveSimPnl >= 0 ? '#34D399' : '#F87171', fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
            ประเมินผลตอนนี้: {_liveSimPnl >= 0 ? '+' : ''}{_liveSimPnl.toFixed(2)} ({_liveSimPnlPct >= 0 ? '+' : ''}{_liveSimPnlPct.toFixed(2)}%)
          </Text>
        )}

        <TouchableOpacity
          onPress={handleRecordSimulatedTrade}
          style={{ backgroundColor: '#2563EB', paddingVertical: 10, borderRadius: 8, alignItems: 'center' }}
        >
          <Text style={{ color: '#fff', fontWeight: '700' }}>คำนวณและแสดงผลกำไรขาดทุนจำลอง</Text>
        </TouchableOpacity>

        {lastTradePnl && (
          <View style={{ marginTop: 10, padding: 10, borderRadius: 8, backgroundColor: '#111827', borderLeftWidth: 4, borderLeftColor: lastTradePnl.pnl >= 0 ? '#10B981' : '#EF4444' }}>
            <Text style={{ color: '#E2E8F0', fontSize: 12 }}>
              ผลล่าสุด ({lastTradePnl.symbol} • {lastTradePnl.timestamp}) • จำนวน {lastTradePnl.qty}
            </Text>
            <Text style={{ color: lastTradePnl.pnl >= 0 ? '#34D399' : '#F87171', fontSize: 16, fontWeight: '800', marginTop: 2 }}>
              {lastTradePnl.pnl >= 0 ? 'กำไรจำลอง +' : 'ขาดทุนจำลอง '}{lastTradePnl.pnl.toFixed(2)} ({lastTradePnl.pnlPct >= 0 ? '+' : ''}{lastTradePnl.pnlPct.toFixed(2)}%)
            </Text>
          </View>
        )}
      </View>

            </View>

            {/* คงไว้: ข่าวสาร 3 แถวเต็ม รูปแบบเดิมทุกประการ */}
            <View style={styles.newsSection}>
              <Text style={styles.newsSectionTitle}>📰 ข่าวสารและบทวิเคราะห์ล่าสุด ({cleanSymbolName(selectedSymbol)})</Text>
              {getMockNews(selectedSymbol).map((news) => (
                <TouchableOpacity 
                  key={news.id} 
                  style={styles.newsCard}
                  onPress={() => handleOpenNews(news.url)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.newsTitle} numberOfLines={2}>{news.title}</Text>
                  <View style={styles.newsMeta}>
                    <Text style={styles.newsSource}>{news.source}</Text>
                    <Text style={styles.newsTime}>{news.time}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>

                  {/* --- AUTO_BOTTOM_SPACER --- */}
        <View style={{ height: 96 }} />
      </ScrollView>
        </View>

        {/* Modal สอดแทรก: หน้าต่างเลือกโบรกเกอร์พันธมิตรผู้ร่วมลงทุน */}
        <Modal animationType="fade" transparent={true} visible={brokerModalVisible}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>🤝 โหมดจำลองและการตั้งค่าพอร์ตทดสอบ</Text>
              <Text style={styles.modalDesc}>เลือกโปรไฟล์พอร์ตจำลองของคุณ เพื่อเชื่อมต่อทดลองวางแผนเทรดและบันทึกสถิติจำลอง:</Text>
              {['Interactive Brokers', 'eToro', 'Finansia'].map((brokerName) => (
                <TouchableOpacity 
                  key={brokerName} 
                  style={styles.brokerSelectBtn} 
                  onPress={() => handleSelectBroker(brokerName)}
                >
                  <Text style={styles.saveButtonText}>{brokerName}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </Modal>

        {/* คงไว้: Modal สมัครสมาชิกพรีเมียมราคา $6.35 ของเดิมเป๊ะ */}
        <Modal animationType="slide" transparent={true} visible={modalVisible} onRequestClose={() => setModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>สมัครสมาชิก Premium</Text>
              <Text style={styles.modalPrice}>$6.35 / เดือน</Text>
              <Text style={styles.modalDesc}>- เข้าถึงข้อมูลอินพุตและกราฟเชิงลึก{'\n'}- ไม่มีโฆษณากวนใจ{'\n'}- ข่าวสารหุ้นเสิร์ฟตรงแบบ Real-time</Text>
              <TouchableOpacity style={styles.payButton} onPress={() => alert('ระบบชำระเงิน Google Play กำลังทำงาน...')}>
                <Text style={styles.saveButtonText}>สมัครสมาชิกตอนนี้</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelButton} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelText}>ไว้ทีหลัง</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { 
    flex: 1, 
    backgroundColor: '#020617',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight + 10 : 15,
    width: screenWidth,
  },
  container: { 
    flex: 1, 
    flexDirection: 'column', 
    backgroundColor: '#0f172a',
    width: screenWidth,
  },
  chartContainer: { flex: 55, borderBottomWidth: 1, borderBottomColor: '#334155', width: '100%' }, 
  topBar: { paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#020617', flexDirection: 'row', alignItems: 'center', width: '100%' },
  barText: { fontSize: 11, color: '#94a3b8', marginRight: 8, fontWeight: 'bold' },
  watchListScroll: { flexDirection: 'row', gap: 6 },
  button: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 5 },
  activeButton: { backgroundColor: '#2563eb' },
  inactiveButton: { backgroundColor: '#1e293b' },
  activeButtonText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  inactiveButtonText: { color: '#cbd5e1', fontSize: 11 },
  webViewWrapper: { flex: 1, width: '100%' },
  
  journalWrapper: { flex: 45, backgroundColor: '#1e293b', paddingHorizontal: 10, paddingVertical: 6, width: '100%' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, paddingHorizontal: 4 },
  journalTitle: { fontSize: 11, fontWeight: 'bold', color: '#60a5fa' },
  
  premiumBtn: { backgroundColor: '#eab308', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5 },
  premiumBtnText: { color: '#000', fontSize: 10, fontWeight: 'bold' },
  badge: { backgroundColor: '#22c55e', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: 'bold' },
  
  journalScroll: { flex: 1 },
  journalContent: { paddingBottom: 10 }, 
  
  formBox: { backgroundColor: '#0f172a', padding: 10, borderRadius: 8, gap: 8, borderWidth: 1, borderColor: '#334155' },
  label: { fontSize: 10, color: '#94a3b8', marginBottom: 2 },
  symbolDisplay: { backgroundColor: '#020617', paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: '#334155', alignItems: 'center', justifyContent: 'center', height: 32 },
  symbolText: { color: '#4ade80', fontWeight: 'bold', fontSize: 11 },
  row: { flexDirection: 'row', gap: 6 },
  flex1: { flex: 1 },
  input: { backgroundColor: '#020617', color: '#fff', fontSize: 11, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6, borderWidth: 1, borderColor: '#334155', height: 32 },
  textArea: { height: 42, textAlignVertical: 'top' },
  saveButton: { backgroundColor: '#2563eb', paddingVertical: 8, borderRadius: 6, alignItems: 'center', marginTop: 2 },
  saveButtonText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },

  newsSection: { marginTop: 14, gap: 8 },
  newsSectionTitle: { fontSize: 11, fontWeight: 'bold', color: '#94a3b8', paddingHorizontal: 4, marginBottom: 2 },
  newsCard: { backgroundColor: '#1e293b', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#334155' },
  newsTitle: { color: '#f8fafc', fontSize: 11, fontWeight: '500', lineHeight: 16 },
  newsMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, alignItems: 'center' },
  newsSource: { color: '#38bdf8', fontSize: 9, fontWeight: 'bold' },
  newsTime: { color: '#64748b', fontSize: 9 },

  modalOverlay: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.8)' },
  modalContent: { backgroundColor: '#1e293b', margin: 20, padding: 25, borderRadius: 15, alignItems: 'center' },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  modalPrice: { color: '#22c55e', fontSize: 24, fontWeight: 'bold', marginVertical: 10 },
  modalDesc: { color: '#cbd5e1', textAlign: 'center', marginBottom: 20 },
  payButton: { backgroundColor: '#2563eb', padding: 12, width: '100%', borderRadius: 6, alignItems: 'center' },
  
  // สไตล์สำหรับปุ่มเลือกโบรกเกอร์โดยเฉพาะ
  brokerSelectBtn: { backgroundColor: '#1e293b', padding: 12, width: '100%', borderRadius: 6, alignItems: 'center', marginBottom: 8, borderWidth: 1, borderColor: '#334155' },
  cancelButton: { marginTop: 15 },
  cancelText: { color: '#94a3b8' }
});

