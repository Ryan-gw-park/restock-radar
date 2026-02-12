/**
 * Web Product Monitor - Popup Script
 * 범용 웹사이트 상품 모니터링
 */

const DEFAULT_KEYWORDS = [];

// 스케줄 프리셋 정의
const SCHEDULE_PRESETS = {
  default: {
    label: '기본 (에르메스 패턴)',
    intervals: {
      PEAK: { min: 60000, max: 300000 },
      NORMAL: { min: 600000, max: 2280000 }
    },
    peakHours: [{ start: 8, end: 10.5 }, { start: 15.5, end: 18 }],
    nightHours: { start: 20.517, end: 7 },
    description: '📅 <strong>집중:</strong> 08:00~10:30, 15:30~18:00 (1~5분)<br>⏱️ <strong>일반:</strong> 10~38분<br>🌙 <strong>야간 (20:31~07:00):</strong> 자동 휴식'
  },
  aggressive: {
    label: '집중 모니터링',
    intervals: {
      PEAK: { min: 30000, max: 90000 },
      NORMAL: { min: 60000, max: 180000 }
    },
    peakHours: [{ start: 7, end: 12 }, { start: 14, end: 20 }],
    nightHours: { start: 23, end: 6 },
    description: '📅 <strong>집중:</strong> 07~12시, 14~20시 (30초~1.5분)<br>⏱️ <strong>일반:</strong> 1~3분<br>🌙 <strong>야간 (23:00~06:00):</strong> 자동 휴식'
  },
  relaxed: {
    label: '여유 모니터링',
    intervals: {
      PEAK: { min: 600000, max: 1800000 },
      NORMAL: { min: 1800000, max: 3600000 }
    },
    peakHours: [{ start: 9, end: 12 }, { start: 14, end: 18 }],
    nightHours: { start: 22, end: 8 },
    description: '📅 <strong>집중:</strong> 09~12시, 14~18시 (10~30분)<br>⏱️ <strong>일반:</strong> 30분~1시간<br>🌙 <strong>야간 (22:00~08:00):</strong> 자동 휴식'
  },
  always: {
    label: '24시간 모니터링',
    intervals: {
      PEAK: { min: 120000, max: 300000 },
      NORMAL: { min: 300000, max: 600000 }
    },
    peakHours: [{ start: 8, end: 12 }, { start: 14, end: 20 }],
    nightHours: { start: 25, end: 0 },  // 야간 없음
    description: '📅 <strong>집중:</strong> 08~12시, 14~20시 (2~5분)<br>⏱️ <strong>일반:</strong> 5~10분<br>🌙 <strong>야간 휴식 없음</strong> (24시간 가동)'
  }
};

document.addEventListener('DOMContentLoaded', async () => {
  // 요소 참조
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const checkCountEl = document.getElementById('checkCount');
  const foundCountEl = document.getElementById('foundCount');
  const timeSlot = document.getElementById('timeSlot');
  const toggleBtn = document.getElementById('toggleBtn');
  const lastFoundSection = document.getElementById('lastFoundSection');
  const lastProductName = document.getElementById('lastProductName');
  const lastProductTime = document.getElementById('lastProductTime');
  const botTokenInput = document.getElementById('botToken');
  const chatIdInput = document.getElementById('chatId');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const testTelegramBtn = document.getElementById('testTelegramBtn');
  const toast = document.getElementById('toast');
  const siteBadge = document.getElementById('siteBadge');
  
  const keywordsContainer = document.getElementById('keywordsContainer');
  const newKeywordInput = document.getElementById('newKeyword');
  const addKeywordBtn = document.getElementById('addKeywordBtn');
  
  const targetUrlInput = document.getElementById('targetUrl');
  const saveUrlBtn = document.getElementById('saveUrlBtn');
  
  const tokenLockIcon = document.getElementById('tokenLockIcon');
  const chatIdLockIcon = document.getElementById('chatIdLockIcon');
  const telegramEditSection = document.getElementById('telegramEditSection');
  const telegramSaveSection = document.getElementById('telegramSaveSection');
  const editTelegramBtn = document.getElementById('editTelegramBtn');
  
  // 스케줄 관련
  const scheduleToggle = document.getElementById('scheduleToggle');
  const scheduleArrow = document.getElementById('scheduleArrow');
  const scheduleBody = document.getElementById('scheduleBody');
  const schedulePreset = document.getElementById('schedulePreset');
  const customSchedule = document.getElementById('customSchedule');
  const saveScheduleBtn = document.getElementById('saveScheduleBtn');
  const scheduleDisplay = document.getElementById('scheduleDisplay');
  
  const resetFoundBtn = document.getElementById('resetFoundBtn');
  
  let isMonitoring = false;
  let currentKeywords = [];
  let isTelegramLocked = false;
  
  // ============== 유틸리티 ==============
  
  function showToast(message, isError = false) {
    toast.textContent = message;
    toast.classList.toggle('error', isError);
    toast.classList.add('show');
    setTimeout(() => { toast.classList.remove('show'); }, 3000);
  }
  
  function getSiteName(url) {
    try {
      return new URL(url).hostname.replace('www.', '');
    } catch {
      return '미설정';
    }
  }
  
  function isValidUrl(string) {
    try {
      const url = new URL(string);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }
  
  // ============== 키워드 ==============
  
  function renderKeywords() {
    keywordsContainer.innerHTML = '';
    
    if (currentKeywords.length === 0) {
      keywordsContainer.innerHTML = '<div class="empty-keywords">키워드를 추가하세요</div>';
      return;
    }
    
    currentKeywords.forEach((keyword, index) => {
      const tag = document.createElement('div');
      tag.className = 'keyword-tag';
      tag.innerHTML = `
        <span>${keyword.toUpperCase()}</span>
        <span class="remove-btn" data-index="${index}">✕</span>
      `;
      keywordsContainer.appendChild(tag);
    });
    
    keywordsContainer.querySelectorAll('.remove-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const index = parseInt(e.target.dataset.index);
        await removeKeyword(index);
      });
    });
  }
  
  async function loadKeywords() {
    const data = await chrome.storage.sync.get(['targetKeywords']);
    currentKeywords = data.targetKeywords || DEFAULT_KEYWORDS;
    renderKeywords();
  }
  
  async function saveKeywords() {
    await chrome.storage.sync.set({ targetKeywords: currentKeywords });
    chrome.runtime.sendMessage({ type: 'KEYWORDS_UPDATED', keywords: currentKeywords });
  }
  
  async function addKeyword() {
    const keyword = newKeywordInput.value.trim().toLowerCase();
    
    if (!keyword) {
      showToast('키워드를 입력하세요', true);
      return;
    }
    
    if (currentKeywords.includes(keyword)) {
      showToast('이미 존재하는 키워드입니다', true);
      return;
    }
    
    currentKeywords.push(keyword);
    await saveKeywords();
    renderKeywords();
    newKeywordInput.value = '';
    showToast(`✅ "${keyword.toUpperCase()}" 추가됨`);
  }
  
  async function removeKeyword(index) {
    if (currentKeywords.length <= 1) {
      showToast('최소 1개의 키워드가 필요합니다', true);
      return;
    }
    
    const removed = currentKeywords.splice(index, 1)[0];
    await saveKeywords();
    renderKeywords();
    showToast(`🗑️ "${removed.toUpperCase()}" 삭제됨`);
  }
  
  // ============== UI 업데이트 ==============
  
  function updateUI(status) {
    isMonitoring = status.enabled;
    
    statusDot.classList.toggle('active', status.enabled);
    statusText.textContent = status.enabled ? '모니터링 중' : '중지됨';
    
    // status badge 활성화 스타일
    const statusBadgeEl = document.getElementById('statusBadge');
    if (statusBadgeEl) statusBadgeEl.classList.toggle('active', status.enabled);
    
    toggleBtn.textContent = status.enabled ? '⏹️ 모니터링 중지' : '▶️ 모니터링 시작';
    toggleBtn.classList.toggle('stop', status.enabled);
    toggleBtn.classList.toggle('start', !status.enabled);
    
    // URL과 키워드가 없으면 시작 버튼 비활성화
    const url = targetUrlInput.value.trim();
    const hasSetup = isValidUrl(url) && currentKeywords.length > 0;
    toggleBtn.disabled = !status.enabled && !hasSetup;
    
    checkCountEl.textContent = status.checkCount || 0;
    foundCountEl.textContent = status.foundCount || 0;
    
    timeSlot.textContent = getTimeSlotLabel(status.timeSlot);
    timeSlot.className = `time-slot-chip ${status.timeSlot}`;
    
    // 사이트 뱃지
    if (status.url) {
      siteBadge.textContent = `🌐 ${getSiteName(status.url)}`;
    }
    
    if (status.lastFound) {
      lastFoundSection.classList.remove('hidden');
      lastProductName.textContent = status.lastFound.name;
      lastProductTime.textContent = new Date(status.lastFound.foundAt).toLocaleString('ko-KR');
    } else {
      lastFoundSection.classList.add('hidden');
    }
  }
  
  function getTimeSlotLabel(slot) {
    const labels = {
      PEAK: '🔥 집중 모니터링',
      NORMAL: '📊 일반 모니터링',
      NIGHT: '🌙 휴식 중'
    };
    return labels[slot] || slot;
  }
  
  async function fetchStatus() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
      updateUI(response);
    } catch (error) {
      console.error('상태 가져오기 실패:', error);
    }
  }
  
  // ============== 설정 ==============
  
  async function loadSettings() {
    const settings = await chrome.storage.sync.get(['telegramBotToken', 'telegramChatId', 'targetUrl', 'schedulePresetName']);
    botTokenInput.value = settings.telegramBotToken || '';
    chatIdInput.value = settings.telegramChatId || '';
    targetUrlInput.value = settings.targetUrl || '';
    
    // 사이트 뱃지 업데이트
    if (settings.targetUrl) {
      siteBadge.textContent = `🌐 ${getSiteName(settings.targetUrl)}`;
    }
    
    // 스케줄 프리셋 로드
    if (settings.schedulePresetName) {
      schedulePreset.value = settings.schedulePresetName;
      updateScheduleDisplay(settings.schedulePresetName);
    }
    
    if (settings.telegramBotToken && settings.telegramChatId) {
      lockTelegramSettings();
    }
  }
  
  function lockTelegramSettings() {
    isTelegramLocked = true;
    botTokenInput.readOnly = true;
    chatIdInput.readOnly = true;
    botTokenInput.classList.add('input-locked');
    chatIdInput.classList.add('input-locked');
    tokenLockIcon.classList.remove('hidden');
    chatIdLockIcon.classList.remove('hidden');
    telegramSaveSection.classList.add('hidden');
    telegramEditSection.classList.remove('hidden');
  }
  
  function unlockTelegramSettings() {
    isTelegramLocked = false;
    botTokenInput.readOnly = false;
    chatIdInput.readOnly = false;
    botTokenInput.classList.remove('input-locked');
    chatIdInput.classList.remove('input-locked');
    tokenLockIcon.classList.add('hidden');
    chatIdLockIcon.classList.add('hidden');
    telegramEditSection.classList.add('hidden');
    telegramSaveSection.classList.remove('hidden');
    botTokenInput.focus();
  }
  
  // ============== URL ==============
  
  async function saveUrl() {
    let url = targetUrlInput.value.trim();
    
    if (!url) {
      showToast('URL을 입력하세요', true);
      return;
    }
    
    // http/https 자동 추가
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
      targetUrlInput.value = url;
    }
    
    if (!isValidUrl(url)) {
      showToast('올바른 URL 형식이 아닙니다', true);
      return;
    }
    
    await chrome.storage.sync.set({ targetUrl: url });
    chrome.runtime.sendMessage({ type: 'URL_UPDATED', url: url });
    
    siteBadge.textContent = `🌐 ${getSiteName(url)}`;
    showToast(`✅ ${getSiteName(url)} 저장됨!`);
    
    // 시작 버튼 상태 갱신
    toggleBtn.disabled = !isMonitoring && !(isValidUrl(url) && currentKeywords.length > 0);
  }
  
  // ============== 스케줄 ==============
  
  function updateScheduleDisplay(presetName) {
    const preset = SCHEDULE_PRESETS[presetName];
    if (preset) {
      scheduleDisplay.innerHTML = preset.description + '<br>🔋 <strong>절전 방지:</strong> 모니터링 중 컴퓨터 안 꺼짐<br>⏰ <strong>정시 알림:</strong> 매시 정각 텔레그램 상태 리포트';
    }
  }
  
  async function saveSchedule() {
    const presetName = schedulePreset.value;
    let config;
    
    if (presetName === 'custom') {
      const peakMin = parseInt(document.getElementById('peakMin').value) || 60;
      const peakMax = parseInt(document.getElementById('peakMax').value) || 300;
      const normalMin = parseInt(document.getElementById('normalMin').value) || 600;
      const normalMax = parseInt(document.getElementById('normalMax').value) || 2280;
      const nightStart = parseInt(document.getElementById('nightStart').value) || 20;
      const nightEnd = parseInt(document.getElementById('nightEnd').value) || 7;
      
      config = {
        intervals: {
          PEAK: { min: peakMin * 1000, max: peakMax * 1000 },
          NORMAL: { min: normalMin * 1000, max: normalMax * 1000 }
        },
        peakHours: [{ start: 8, end: 10.5 }, { start: 15.5, end: 18 }],
        nightHours: { start: nightStart + 0.517, end: nightEnd }
      };
      
      scheduleDisplay.innerHTML = `📅 <strong>피크:</strong> ${peakMin}초~${peakMax}초<br>⏱️ <strong>일반:</strong> ${normalMin}초~${normalMax}초<br>🌙 <strong>야간 (${nightStart}:31~${nightEnd}:00):</strong> 자동 휴식<br>🔋 <strong>절전 방지:</strong> 모니터링 중 컴퓨터 안 꺼짐<br>⏰ <strong>정시 알림:</strong> 매시 정각 텔레그램 상태 리포트`;
    } else {
      const preset = SCHEDULE_PRESETS[presetName];
      config = {
        intervals: preset.intervals,
        peakHours: preset.peakHours,
        nightHours: preset.nightHours
      };
      updateScheduleDisplay(presetName);
    }
    
    await chrome.storage.sync.set({ 
      scheduleConfig: config,
      schedulePresetName: presetName
    });
    chrome.runtime.sendMessage({ type: 'SCHEDULE_UPDATED' });
    showToast('✅ 스케줄 저장됨!');
  }
  
  // ============== 텔레그램 ==============
  
  async function saveSettings() {
    const botToken = botTokenInput.value.trim();
    const chatId = chatIdInput.value.trim();
    
    if (!botToken || !chatId) {
      showToast('Bot Token과 Chat ID를 모두 입력하세요', true);
      return;
    }
    
    await chrome.storage.sync.set({
      telegramBotToken: botToken,
      telegramChatId: chatId
    });
    
    showToast('✅ 텔레그램 설정 저장됨!');
    lockTelegramSettings();
  }
  
  // ============== 모니터링 토글 ==============
  
  async function toggleMonitoring() {
    // 시작 전 검증
    if (!isMonitoring) {
      const url = targetUrlInput.value.trim();
      if (!url || !isValidUrl(url)) {
        showToast('모니터링할 URL을 먼저 설정하세요', true);
        return;
      }
      if (currentKeywords.length === 0) {
        showToast('검색 키워드를 먼저 추가하세요', true);
        return;
      }
    }
    
    toggleBtn.disabled = true;
    const originalText = toggleBtn.textContent;
    toggleBtn.textContent = '처리 중...';
    
    try {
      const messageType = isMonitoring ? 'STOP_MONITORING' : 'START_MONITORING';
      
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('시간 초과')), 10000)
      );
      
      const messagePromise = chrome.runtime.sendMessage({ type: messageType });
      const result = await Promise.race([messagePromise, timeoutPromise]);
      
      if (!isMonitoring && result && !result.success) {
        showToast(`❌ ${result.error}`, true);
      } else if (isMonitoring) {
        showToast('모니터링이 중지되었습니다.');
      } else {
        showToast('🚀 모니터링을 시작합니다!');
      }
      
      setTimeout(fetchStatus, 500);
    } catch (error) {
      console.error('토글 오류:', error);
      showToast(`❌ ${error.message || '오류 발생'}`, true);
    } finally {
      toggleBtn.disabled = false;
      toggleBtn.textContent = originalText;
    }
  }
  
  async function testTelegram() {
    testTelegramBtn.disabled = true;
    testTelegramBtn.textContent = '전송 중...';
    
    try {
      await saveSettings();
      
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('시간 초과')), 15000)
      );
      
      const messagePromise = chrome.runtime.sendMessage({ type: 'TEST_TELEGRAM' });
      const response = await Promise.race([messagePromise, timeoutPromise]);
      
      if (response && response.success) {
        showToast('✅ 테스트 알림 전송 완료!');
      } else {
        showToast(`❌ ${response?.error || '전송 실패'}`, true);
      }
    } catch (error) {
      console.error('테스트 오류:', error);
      showToast(`❌ ${error.message || '오류 발생'}`, true);
    } finally {
      testTelegramBtn.disabled = false;
      testTelegramBtn.textContent = '🧪 테스트 알림';
    }
  }
  
  // ============== 이벤트 리스너 ==============
  
  toggleBtn.addEventListener('click', toggleMonitoring);
  saveSettingsBtn.addEventListener('click', saveSettings);
  testTelegramBtn.addEventListener('click', testTelegram);
  editTelegramBtn.addEventListener('click', () => {
    unlockTelegramSettings();
    showToast('✏️ 텔레그램 설정을 수정할 수 있습니다');
  });
  
  addKeywordBtn.addEventListener('click', addKeyword);
  newKeywordInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addKeyword();
  });
  
  saveUrlBtn.addEventListener('click', saveUrl);
  
  // 스케줄 접기/펼치기
  scheduleToggle.addEventListener('click', () => {
    scheduleBody.classList.toggle('open');
    scheduleArrow.classList.toggle('open');
  });
  
  schedulePreset.addEventListener('change', () => {
    const val = schedulePreset.value;
    customSchedule.classList.toggle('hidden', val !== 'custom');
    if (val !== 'custom') {
      updateScheduleDisplay(val);
    }
  });
  
  saveScheduleBtn.addEventListener('click', saveSchedule);
  
  // 발견 기록 초기화
  resetFoundBtn.addEventListener('click', async () => {
    if (confirm('발견 기록을 초기화하시겠습니까?\n이전에 알림 보낸 제품도 다시 알림을 받게 됩니다.')) {
      await chrome.runtime.sendMessage({ type: 'RESET_FOUND' });
      showToast('🔄 발견 기록 초기화됨');
      setTimeout(fetchStatus, 500);
    }
  });
  
  // ============== 초기화 ==============
  
  await loadSettings();
  await loadKeywords();
  await fetchStatus();
  
  setInterval(fetchStatus, 5000);
});
