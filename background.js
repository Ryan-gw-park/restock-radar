/**
 * Web Product Monitor - Background Service Worker
 * 범용 웹사이트 상품 모니터링
 */

// ============== 설정 ==============
const CONFIG = {
  DEFAULT_URL: '',
  DEFAULT_KEYWORDS: [],
  
  INTERVALS: {
    PEAK: { min: 60000, max: 300000 },       // 1~5분
    NORMAL: { min: 600000, max: 2280000 }     // 10~38분
  },
  
  // 기본 피크 시간 (사용자 설정으로 오버라이드 가능)
  PEAK_HOURS: [
    { start: 8, end: 10.5 },
    { start: 15.5, end: 18 }
  ],
  
  NIGHT_HOURS: { start: 20.517, end: 7 }
};

// ============== 상태 관리 ==============
let monitoringEnabled = false;
let monitoringTabId = null;
let lastCheckTime = null;
let foundProducts = new Set();
let checkCount = 0;
let lastFoundProduct = null;
let currentKeywords = CONFIG.DEFAULT_KEYWORDS;
let currentTargetUrl = CONFIG.DEFAULT_URL;

let hourlyStats = {
  checksThisHour: 0,
  productChangesDetected: false,
  targetFound: false,
  lastProductList: [],
  lastHourlyReport: null
};

// ============== 유틸리티 함수 ==============

async function loadKeywords() {
  try {
    const data = await chrome.storage.sync.get(['targetKeywords']);
    currentKeywords = data.targetKeywords || CONFIG.DEFAULT_KEYWORDS;
    console.log('[Monitor] 키워드 로드됨:', currentKeywords);
  } catch (e) {
    console.error('[Monitor] 키워드 로드 실패:', e);
    currentKeywords = CONFIG.DEFAULT_KEYWORDS;
  }
  return currentKeywords;
}

async function loadTargetUrl() {
  try {
    const data = await chrome.storage.sync.get(['targetUrl']);
    currentTargetUrl = data.targetUrl || CONFIG.DEFAULT_URL;
    console.log('[Monitor] URL 로드됨:', currentTargetUrl);
  } catch (e) {
    console.error('[Monitor] URL 로드 실패:', e);
    currentTargetUrl = CONFIG.DEFAULT_URL;
  }
  return currentTargetUrl;
}

async function loadScheduleConfig() {
  try {
    const data = await chrome.storage.sync.get(['scheduleConfig']);
    if (data.scheduleConfig) {
      if (data.scheduleConfig.peakHours) CONFIG.PEAK_HOURS = data.scheduleConfig.peakHours;
      if (data.scheduleConfig.nightHours) CONFIG.NIGHT_HOURS = data.scheduleConfig.nightHours;
      if (data.scheduleConfig.intervals) {
        if (data.scheduleConfig.intervals.PEAK) CONFIG.INTERVALS.PEAK = data.scheduleConfig.intervals.PEAK;
        if (data.scheduleConfig.intervals.NORMAL) CONFIG.INTERVALS.NORMAL = data.scheduleConfig.intervals.NORMAL;
      }
    }
  } catch (e) {
    console.log('[Monitor] 스케줄 설정 로드 실패, 기본값 사용');
  }
}

function getCurrentTimeSlot() {
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60;
  
  if (hour >= CONFIG.NIGHT_HOURS.start || hour < CONFIG.NIGHT_HOURS.end) {
    return 'NIGHT';
  }
  
  for (const peak of CONFIG.PEAK_HOURS) {
    if (hour >= peak.start && hour < peak.end) {
      return 'PEAK';
    }
  }
  
  return 'NORMAL';
}

function getNextInterval() {
  const timeSlot = getCurrentTimeSlot();
  
  if (timeSlot === 'NIGHT') {
    const now = new Date();
    const nextMorning = new Date();
    
    if (now.getHours() >= CONFIG.NIGHT_HOURS.start) {
      nextMorning.setDate(nextMorning.getDate() + 1);
    }
    nextMorning.setHours(7, 0, 0, 0);
    
    const waitTime = nextMorning - now;
    console.log(`[Monitor] 🌙 야간 - 다음 체크: 아침 7시 (${Math.round(waitTime/60000)}분 후)`);
    return waitTime;
  }
  
  const interval = CONFIG.INTERVALS[timeSlot];
  const randomInterval = Math.floor(Math.random() * (interval.max - interval.min) + interval.min);
  
  console.log(`[Monitor] 시간대: ${timeSlot}, 다음 체크: ${Math.round(randomInterval/60000)}분 후`);
  return randomInterval;
}

function getSiteName(url) {
  try {
    const hostname = new URL(url).hostname;
    return hostname.replace('www.', '');
  } catch {
    return url || '미설정';
  }
}

// ============== 텔레그램 ==============

async function sendTelegramNotification(product) {
  try {
    const settings = await chrome.storage.sync.get(['telegramBotToken', 'telegramChatId']);
    
    if (!settings.telegramBotToken || !settings.telegramChatId) {
      console.log('[Monitor] 텔레그램 설정 없음');
      return false;
    }
    
    const celebrationEmojis = '🎉🎊🥳🎈🎁✨💫🌟⭐🔥💥🚀🏆👑💎🦋🌈';
    const keywordDisplay = (product.keyword || 'TARGET').toUpperCase();
    const siteName = getSiteName(currentTargetUrl);
    
    const message = `${celebrationEmojis}

🛍️🛍️🛍️ *${keywordDisplay} 발견!!!* 🛍️🛍️🛍️

${celebrationEmojis}

📦 *제품명:* ${product.name}
💰 *가격:* ${product.price || '가격 확인 필요'}
🔗 *링크:* ${product.url}
🏷️ *키워드:* ${keywordDisplay}
🌐 *사이트:* ${siteName}

⏰ *발견 시각:* ${new Date().toLocaleString('ko-KR')}

🏃‍♂️💨 *지금 당장 확인하세요!!!* 💨🏃‍♂️

${celebrationEmojis}`;

    const response = await fetch(
      `https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: settings.telegramChatId,
          text: message,
          parse_mode: 'Markdown',
          disable_web_page_preview: false
        })
      }
    );
    
    const result = await response.json();
    console.log('[Monitor] 텔레그램 응답:', result.ok ? '성공' : result.description);
    return result.ok;
  } catch (error) {
    console.error('[Monitor] 텔레그램 전송 실패:', error);
    return false;
  }
}

async function sendHourlyStatusReport() {
  try {
    const timeSlot = getCurrentTimeSlot();
    if (timeSlot === 'NIGHT') {
      console.log('[Monitor] 야간 - 정시 알림 스킵');
      return;
    }
    
    const settings = await chrome.storage.sync.get(['telegramBotToken', 'telegramChatId']);
    
    if (!settings.telegramBotToken || !settings.telegramChatId) {
      console.log('[Monitor] 텔레그램 설정 없어 정시 알림 스킵');
      return;
    }
    
    const now = new Date();
    const timeStr = now.toLocaleString('ko-KR');
    const timeSlotEmoji = timeSlot === 'PEAK' ? '🔥' : '📊';
    const keywordsDisplay = currentKeywords.length > 0 ? currentKeywords.join(', ').toUpperCase() : '(없음)';
    const siteName = getSiteName(currentTargetUrl);
    
    let message = '';
    
    if (hourlyStats.targetFound) {
      const emoji = '🎉🎊🥳🎈✨💫🌟⭐🔥💥🚀🏆👑💎';
      message = `${emoji}

⏰ *[${now.getHours()}시 정시 알림]*

🛍️🛍️🛍️ *타겟 제품 발견됨!!!* 🛍️🛍️🛍️

✅ 사이트 감지: 정상
✅ 상품 변경: 감지됨
✅ *타겟 발견!!!*

📈 이번 시간 체크: ${hourlyStats.checksThisHour}회
⏱️ 현재 시간대: ${timeSlotEmoji} ${timeSlot}
🔍 검색 키워드: ${keywordsDisplay}
🌐 모니터링: ${siteName}

${emoji}`;
    } else if (hourlyStats.productChangesDetected) {
      message = `📦 *[${now.getHours()}시 정시 알림]*

✅ 사이트 감지: 정상
⚠️ 상품 변경: 감지됨
❌ 타겟 제품: 아직 없음

📈 이번 시간 체크: ${hourlyStats.checksThisHour}회
⏱️ 현재 시간대: ${timeSlotEmoji} ${timeSlot}
🔍 검색 키워드: ${keywordsDisplay}
🌐 모니터링: ${siteName}
🕐 알림 시각: ${timeStr}

_새 상품이 올라왔지만 타겟은 아니에요._`;
    } else {
      message = `✅ *[${now.getHours()}시 정시 알림]*

✅ 사이트 감지: 정상
➖ 상품 변경: 없음
❌ 타겟 제품: 아직 없음

📈 이번 시간 체크: ${hourlyStats.checksThisHour}회
⏱️ 현재 시간대: ${timeSlotEmoji} ${timeSlot}
🔍 검색 키워드: ${keywordsDisplay}
🌐 모니터링: ${siteName}
🕐 알림 시각: ${timeStr}

_정상 모니터링 중입니다._ 🔍`;
    }
    
    const response = await fetch(
      `https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: settings.telegramChatId,
          text: message,
          parse_mode: 'Markdown'
        })
      }
    );
    
    const result = await response.json();
    if (result.ok) {
      console.log('[Monitor] 정시 알림 전송 완료');
      hourlyStats.checksThisHour = 0;
      hourlyStats.productChangesDetected = false;
      hourlyStats.targetFound = false;
    }
  } catch (error) {
    console.error('[Monitor] 정시 알림 전송 실패:', error);
  }
}

function showChromeNotification(product) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: '🛍️ 타겟 제품 발견!',
    message: `${product.name}\n${product.price || ''}`,
    priority: 2,
    requireInteraction: true
  });
}

// ============== 상태 저장/로드 ==============

async function saveState() {
  try {
    await chrome.storage.local.set({
      monitoringEnabled,
      monitoringTabId,
      lastCheckTime: lastCheckTime?.toISOString(),
      checkCount,
      foundProducts: Array.from(foundProducts),
      lastFoundProduct
    });
    console.log('[Monitor] 상태 저장됨:', { monitoringEnabled, monitoringTabId, checkCount });
  } catch (e) {
    console.error('[Monitor] 상태 저장 실패:', e);
  }
}

async function loadState() {
  try {
    const state = await chrome.storage.local.get([
      'monitoringEnabled',
      'monitoringTabId',
      'lastCheckTime',
      'checkCount',
      'foundProducts',
      'lastFoundProduct'
    ]);
    
    monitoringEnabled = state.monitoringEnabled || false;
    lastCheckTime = state.lastCheckTime ? new Date(state.lastCheckTime) : null;
    checkCount = state.checkCount || 0;
    foundProducts = new Set(state.foundProducts || []);
    lastFoundProduct = state.lastFoundProduct || null;
    
    if (state.monitoringTabId) {
      try {
        const tab = await chrome.tabs.get(state.monitoringTabId);
        if (tab) {
          monitoringTabId = state.monitoringTabId;
        }
      } catch (e) {
        monitoringTabId = null;
      }
    }
    
    console.log('[Monitor] 상태 로드됨:', { monitoringEnabled, monitoringTabId, checkCount });
  } catch (e) {
    console.error('[Monitor] 상태 로드 실패:', e);
  }
}

// ============== Content Script 주입 ==============

async function injectContentScript(tabId) {
  try {
    // 키워드를 먼저 storage에 확실히 저장
    await chrome.storage.sync.set({ targetKeywords: currentKeywords });
    
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['content.js']
    });
    console.log('[Monitor] Content script 주입 성공:', tabId);
    return true;
  } catch (error) {
    console.error('[Monitor] Content script 주입 실패:', error);
    return false;
  }
}

// ============== 모니터링 ==============

async function refreshMonitoringTab() {
  if (!monitoringEnabled) return;
  
  if (!currentTargetUrl) {
    console.log('[Monitor] ⚠️ 모니터링 URL이 설정되지 않음');
    scheduleNextRefresh();
    return;
  }
  
  const timeSlot = getCurrentTimeSlot();
  if (timeSlot === 'NIGHT') {
    console.log('[Monitor] 🌙 야간 - 새로고침 스킵');
    scheduleNextRefresh();
    return;
  }
  
  try {
    if (monitoringTabId) {
      try {
        const tab = await chrome.tabs.get(monitoringTabId);
        if (tab) {
          await chrome.tabs.reload(monitoringTabId);
          console.log('[Monitor] 탭 새로고침');
          
          // 페이지 로드 후 content script 주입 (약간의 딜레이)
          setTimeout(() => injectContentScript(monitoringTabId), 3000);
        }
      } catch (e) {
        monitoringTabId = null;
      }
    }
    
    if (!monitoringTabId) {
      const tab = await chrome.tabs.create({
        url: currentTargetUrl,
        active: false
      });
      monitoringTabId = tab.id;
      console.log('[Monitor] 새 탭 생성:', tab.id);
      
      // 새 탭 로드 후 content script 주입
      setTimeout(() => injectContentScript(tab.id), 4000);
    }
  } catch (error) {
    console.error('[Monitor] 새로고침 오류:', error);
  }
  
  lastCheckTime = new Date();
  checkCount++;
  await saveState();
  
  scheduleNextRefresh();
}

function scheduleNextRefresh() {
  if (!monitoringEnabled) return;
  
  const interval = getNextInterval();
  
  chrome.alarms.create('refreshAlarm', {
    delayInMinutes: interval / 60000
  });
}

function scheduleHourlyAlarm() {
  const now = new Date();
  const nextHour = new Date(now);
  nextHour.setHours(now.getHours() + 1, 0, 0, 0);
  const minutesUntilNextHour = (nextHour - now) / 60000;
  
  chrome.alarms.create('hourlyStatusAlarm', {
    delayInMinutes: minutesUntilNextHour,
    periodInMinutes: 60
  });
  
  console.log(`[Monitor] 정시 알람: ${Math.round(minutesUntilNextHour)}분 후`);
}

async function startMonitoring() {
  console.log('[Monitor] 모니터링 시작 요청');
  
  monitoringEnabled = true;
  checkCount = 0;
  
  await loadKeywords();
  await loadTargetUrl();
  await loadScheduleConfig();
  
  if (!currentTargetUrl) {
    console.log('[Monitor] ⚠️ URL이 설정되지 않았습니다');
    return { success: false, error: 'URL을 먼저 설정해주세요' };
  }
  
  if (currentKeywords.length === 0) {
    console.log('[Monitor] ⚠️ 키워드가 설정되지 않았습니다');
    return { success: false, error: '키워드를 먼저 설정해주세요' };
  }
  
  hourlyStats = {
    checksThisHour: 0,
    productChangesDetected: false,
    targetFound: false,
    lastProductList: [],
    lastHourlyReport: null
  };
  
  await saveState();
  
  try {
    chrome.power.requestKeepAwake('display');
    console.log('[Monitor] 🔋 절전 모드 방지 활성화');
  } catch (e) {
    console.log('[Monitor] 절전 모드 방지 실패:', e);
  }
  
  scheduleHourlyAlarm();
  
  console.log('[Monitor] 모니터링 시작!');
  console.log('[Monitor] URL:', currentTargetUrl);
  console.log('[Monitor] 키워드:', currentKeywords.join(', '));
  
  await refreshMonitoringTab();
  return { success: true };
}

async function stopMonitoring() {
  console.log('[Monitor] 모니터링 중지 요청');
  
  monitoringEnabled = false;
  
  await chrome.alarms.clear('refreshAlarm');
  await chrome.alarms.clear('hourlyStatusAlarm');
  
  try {
    chrome.power.releaseKeepAwake();
  } catch (e) {}
  
  if (monitoringTabId) {
    try {
      await chrome.tabs.remove(monitoringTabId);
    } catch (e) {}
    monitoringTabId = null;
  }
  
  await saveState();
  console.log('[Monitor] 모니터링 중지됨');
}

async function handleProductsFound(products, allProductNames = []) {
  hourlyStats.checksThisHour++;
  
  const currentProductSet = new Set(allProductNames);
  const previousProductSet = new Set(hourlyStats.lastProductList);
  
  const newProducts = allProductNames.filter(p => !previousProductSet.has(p));
  const removedProducts = hourlyStats.lastProductList.filter(p => !currentProductSet.has(p));
  
  if (newProducts.length > 0 || removedProducts.length > 0) {
    hourlyStats.productChangesDetected = true;
    console.log('[Monitor] 📦 상품 변동!', { new: newProducts.length, removed: removedProducts.length });
  }
  
  hourlyStats.lastProductList = allProductNames;
  
  if (!products || products.length === 0) return;
  
  for (const product of products) {
    const productId = `${product.name}_${product.url}`;
    
    if (foundProducts.has(productId)) {
      console.log('[Monitor] 이미 알림 보낸 제품');
      continue;
    }
    
    console.log('[Monitor] 🎉 새 제품 발견!', product);
    
    hourlyStats.targetFound = true;
    
    await sendTelegramNotification(product);
    showChromeNotification(product);
    
    foundProducts.add(productId);
    lastFoundProduct = {
      ...product,
      foundAt: new Date().toISOString()
    };
  }
  
  await saveState();
}

async function testTelegram() {
  console.log('[Monitor] 텔레그램 테스트 시작');
  
  try {
    const settings = await chrome.storage.sync.get(['telegramBotToken', 'telegramChatId']);
    
    if (!settings.telegramBotToken || !settings.telegramChatId) {
      return { success: false, error: '텔레그램 설정이 필요합니다.' };
    }
    
    const siteName = getSiteName(currentTargetUrl);
    const keywordsDisplay = currentKeywords.length > 0 ? currentKeywords.join(', ').toUpperCase() : '(없음)';
    
    const message = `🧪 *테스트 알림*

✅ 텔레그램 연결 성공!
⏰ ${new Date().toLocaleString('ko-KR')}
🔍 검색 키워드: ${keywordsDisplay}
🌐 모니터링: ${siteName}
🔗 URL: ${currentTargetUrl || '(미설정)'}

_웹 모니터링이 정상 작동합니다._`;

    const response = await fetch(
      `https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: settings.telegramChatId,
          text: message,
          parse_mode: 'Markdown'
        })
      }
    );
    
    const result = await response.json();
    console.log('[Monitor] 텔레그램 테스트 결과:', result);
    
    return { success: result.ok, error: result.ok ? null : result.description };
  } catch (error) {
    console.error('[Monitor] 텔레그램 테스트 실패:', error);
    return { success: false, error: error.message };
  }
}

// ============== 이벤트 핸들러 ==============

// 탭 로드 완료 시 content script 주입
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (tabId === monitoringTabId && changeInfo.status === 'complete' && monitoringEnabled) {
    console.log('[Monitor] 모니터링 탭 로드 완료, content script 주입');
    setTimeout(() => injectContentScript(tabId), 2000);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  console.log('[Monitor] 알람:', alarm.name);
  
  await loadState();
  await loadKeywords();
  await loadTargetUrl();
  await loadScheduleConfig();
  
  if (alarm.name === 'refreshAlarm' && monitoringEnabled) {
    const timeSlot = getCurrentTimeSlot();
    if (timeSlot === 'NIGHT') {
      console.log('[Monitor] 🌙 야간 - 새로고침 스킵');
      scheduleNextRefresh();
      return;
    }
    await refreshMonitoringTab();
  }
  
  if (alarm.name === 'hourlyStatusAlarm' && monitoringEnabled) {
    const timeSlot = getCurrentTimeSlot();
    if (timeSlot === 'NIGHT') {
      console.log('[Monitor] 🌙 야간 - 정시 알림 스킵');
      return;
    }
    await sendHourlyStatusReport();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[Monitor] 메시지:', message.type);
  
  (async () => {
    try {
      if (message.type === 'GET_STATUS') {
        await loadState();
        await loadKeywords();
        await loadTargetUrl();
        
        sendResponse({
          enabled: monitoringEnabled,
          lastCheck: lastCheckTime?.toISOString(),
          checkCount,
          timeSlot: getCurrentTimeSlot(),
          foundCount: foundProducts.size,
          lastFound: lastFoundProduct,
          url: currentTargetUrl,
          keywords: currentKeywords
        });
        return;
      }
      
      switch (message.type) {
        case 'START_MONITORING':
          const startResult = await startMonitoring();
          sendResponse(startResult);
          break;
          
        case 'STOP_MONITORING':
          await stopMonitoring();
          sendResponse({ success: true });
          break;
          
        case 'TEST_TELEGRAM':
          const result = await testTelegram();
          sendResponse(result);
          break;
          
        case 'KEYWORDS_UPDATED':
          currentKeywords = message.keywords;
          console.log('[Monitor] 키워드 업데이트:', currentKeywords);
          sendResponse({ success: true });
          break;
          
        case 'URL_UPDATED':
          currentTargetUrl = message.url;
          console.log('[Monitor] URL 업데이트:', currentTargetUrl);
          if (monitoringEnabled && monitoringTabId) {
            try {
              await chrome.tabs.remove(monitoringTabId);
              monitoringTabId = null;
            } catch (e) {}
          }
          sendResponse({ success: true });
          break;
          
        case 'SCHEDULE_UPDATED':
          await loadScheduleConfig();
          console.log('[Monitor] 스케줄 업데이트됨');
          sendResponse({ success: true });
          break;
          
        case 'GET_KEYWORDS':
          sendResponse({ keywords: currentKeywords });
          break;
          
        case 'PRODUCTS_FOUND':
          await handleProductsFound(message.products, message.allProductNames || []);
          sendResponse({ received: true });
          break;
          
        case 'PAGE_SCANNED':
          await handleProductsFound([], message.allProductNames || []);
          sendResponse({ received: true });
          break;
          
        case 'PAGE_LOADED':
          console.log('[Monitor] 페이지 로드됨');
          sendResponse({ received: true });
          break;
          
        case 'RESET_FOUND':
          foundProducts.clear();
          lastFoundProduct = null;
          await saveState();
          sendResponse({ success: true });
          break;
          
        default:
          sendResponse({ error: 'Unknown message type' });
      }
    } catch (error) {
      console.error('[Monitor] 메시지 처리 오류:', error);
      sendResponse({ error: error.message });
    }
  })();
  
  return true;
});

chrome.runtime.onStartup.addListener(async () => {
  console.log('[Monitor] 브라우저 시작');
  await loadState();
  await loadKeywords();
  await loadTargetUrl();
  await loadScheduleConfig();
  
  if (monitoringEnabled) {
    scheduleNextRefresh();
    scheduleHourlyAlarm();
  }
});

chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('[Monitor] 설치됨:', details.reason);
  
  const existing = await chrome.storage.sync.get(['targetKeywords', 'targetUrl']);
  
  if (!existing.targetKeywords) {
    await chrome.storage.sync.set({ targetKeywords: CONFIG.DEFAULT_KEYWORDS });
  }
  if (!existing.targetUrl) {
    await chrome.storage.sync.set({ targetUrl: CONFIG.DEFAULT_URL });
  }
  
  await loadKeywords();
  await loadTargetUrl();
});

// 초기화
(async () => {
  await loadState();
  await loadKeywords();
  await loadTargetUrl();
  await loadScheduleConfig();
  
  console.log('[Monitor] 초기화 완료', {
    monitoringEnabled,
    checkCount,
    keywords: currentKeywords,
    url: currentTargetUrl
  });
  
  if (monitoringEnabled) {
    scheduleNextRefresh();
    scheduleHourlyAlarm();
  }
})();
