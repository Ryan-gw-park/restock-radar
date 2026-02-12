/**
 * Web Product Monitor - Content Script
 * 범용 웹사이트에서 키워드 기반 제품 검색
 */

(function() {
  'use strict';
  
  // 중복 실행 방지
  if (window.__webMonitorLoaded) return;
  window.__webMonitorLoaded = true;
  
  let TARGET_KEYWORDS = [];
  
  console.log('[Monitor] Content script 로드됨:', window.location.href);
  
  /**
   * 키워드 로드
   */
  async function loadKeywords() {
    try {
      const data = await chrome.storage.sync.get(['targetKeywords']);
      TARGET_KEYWORDS = data.targetKeywords || [];
      console.log('[Monitor] 검색 키워드 로드됨:', TARGET_KEYWORDS.join(', '));
    } catch (e) {
      console.log('[Monitor] 키워드 로드 실패');
    }
  }
  
  /**
   * 페이지에서 제품 정보 추출 (범용)
   */
  function scanForProducts() {
    const targetProducts = [];
    const allProductNames = [];
    
    console.log('[Monitor] 페이지 스캔 시작...');
    console.log('[Monitor] 현재 URL:', window.location.href);
    
    if (TARGET_KEYWORDS.length === 0) {
      console.log('[Monitor] ⚠️ 키워드가 설정되지 않음');
      return { targetProducts, allProductNames };
    }
    
    // === 방법 1: 제품 요소 기반 스캔 ===
    // 범용적인 제품 선택자 (다양한 쇼핑몰 대응)
    const productSelectors = [
      // 일반적인 제품 컨테이너
      '[class*="product-item"]',
      '[class*="product-card"]',
      '[class*="product-tile"]',
      '[class*="product-grid"] > *',
      '[class*="product-list"] > *',
      '[class*="ProductItem"]',
      '[class*="ProductCard"]',
      // 아티클/리스트 기반
      'article[class*="product"]',
      'li[class*="product"]',
      'div[class*="item-card"]',
      '[class*="goods-item"]',
      '[class*="goods-card"]',
      // 데이터 속성 기반
      '[data-component="product"]',
      '[data-testid*="product"]',
      '[data-type="product"]',
      '[data-item-type="product"]',
      // 링크 기반 (일반적인 쇼핑몰 URL 패턴)
      'a[href*="/product/"]',
      'a[href*="/products/"]',
      'a[href*="/item/"]',
      'a[href*="/goods/"]',
      'a[href*="/shop/"]',
      // 그리드/카탈로그
      '[class*="catalog"] > *',
      '[class*="grid-item"]',
      '[class*="collection-item"]',
      '[class*="search-result"] > *'
    ];
    
    let productElements = [];
    let matchedSelector = '';
    
    for (const selector of productSelectors) {
      try {
        const elements = document.querySelectorAll(selector);
        if (elements.length > 0) {
          productElements = Array.from(elements);
          matchedSelector = selector;
          console.log(`[Monitor] ✅ ${elements.length}개 요소 발견 (${selector})`);
          break;
        }
      } catch (e) {
        continue;
      }
    }
    
    // 각 제품 요소에서 정보 추출
    for (const elem of productElements) {
      const text = elem.textContent?.toLowerCase() || '';
      const productName = extractCleanText(elem);
      
      if (productName && productName.length > 2) {
        allProductNames.push(productName);
      }
      
      // 타겟 키워드 검색
      for (const keyword of TARGET_KEYWORDS) {
        if (text.includes(keyword.toLowerCase())) {
          const product = extractProductInfo(elem, keyword);
          if (product) {
            const isDuplicate = targetProducts.some(p => p.url === product.url && p.name === product.name);
            if (!isDuplicate) {
              targetProducts.push(product);
              console.log(`[Monitor] 🎉 "${keyword}" 발견!`, product);
            }
          }
          break;
        }
      }
    }
    
    // === 방법 2: 전체 페이지 텍스트 검색 (fallback) ===
    if (productElements.length === 0) {
      console.log('[Monitor] ⚠️ 제품 요소를 찾지 못함, 전체 텍스트 검색...');
      
      // 페이지의 모든 텍스트 노드에서 검색
      const pageText = document.body.textContent?.toLowerCase() || '';
      
      // 링크 텍스트 수집
      const allLinks = document.querySelectorAll('a');
      allLinks.forEach(link => {
        const text = link.textContent?.trim() || '';
        if (text.length > 2 && text.length < 200) {
          allProductNames.push(text);
        }
      });
      
      for (const keyword of TARGET_KEYWORDS) {
        if (pageText.includes(keyword.toLowerCase())) {
          console.log(`[Monitor] 📄 페이지 텍스트에서 "${keyword}" 발견!`);
          
          // 키워드가 포함된 링크 찾기
          const matchingLinks = Array.from(allLinks).filter(link => 
            link.textContent?.toLowerCase().includes(keyword.toLowerCase())
          );
          
          for (const link of matchingLinks) {
            const product = extractProductInfo(link, keyword);
            if (product) {
              const isDuplicate = targetProducts.some(p => p.url === product.url);
              if (!isDuplicate) {
                targetProducts.push(product);
              }
            }
          }
          
          // 링크를 못 찾았으면 일반 알림
          if (matchingLinks.length === 0) {
            targetProducts.push({
              name: `${keyword.toUpperCase()} (페이지에서 발견)`,
              url: window.location.href,
              price: '직접 확인 필요',
              image: null,
              keyword: keyword
            });
          }
        }
      }
    }
    
    console.log(`[Monitor] 📊 결과: 총 ${allProductNames.length}개 항목, 타겟: ${targetProducts.length}개`);
    if (allProductNames.length > 0) {
      console.log('[Monitor] 항목 샘플:', allProductNames.slice(0, 5));
    }
    
    return { targetProducts, allProductNames };
  }
  
  /**
   * 요소에서 깨끗한 텍스트 추출
   */
  function extractCleanText(element) {
    const nameSelectors = [
      '[class*="product-name"]', '[class*="ProductName"]',
      '[class*="product-title"]', '[class*="ProductTitle"]',
      '[class*="item-name"]', '[class*="item-title"]',
      '[class*="goods-name"]', '[class*="goods-title"]',
      '[class*="title"]', '[class*="name"]',
      'h2', 'h3', 'h4',
      'span[class*="product"]'
    ];
    
    for (const selector of nameSelectors) {
      try {
        const nameElem = element.querySelector(selector);
        if (nameElem?.textContent?.trim()) {
          return nameElem.textContent.trim();
        }
      } catch (e) { continue; }
    }
    
    // 줄바꿈으로 분리하고 첫 번째 의미있는 텍스트
    const lines = element.textContent?.split('\n').filter(s => s.trim()) || [];
    return lines[0]?.trim() || '';
  }
  
  /**
   * 제품 요소에서 정보 추출 (범용)
   */
  function extractProductInfo(element, keyword = '') {
    try {
      // 제품명 추출
      let name = extractCleanText(element);
      if (!name) {
        name = keyword.toUpperCase() || '제품명 확인 필요';
      }
      
      // 가격 추출
      let price = '';
      const priceSelectors = [
        '[class*="price"]', '[class*="Price"]',
        '[data-price]', '[class*="amount"]',
        '[class*="cost"]', '[class*="won"]',
        '[class*="dollar"]', '[class*="euro"]'
      ];
      
      for (const selector of priceSelectors) {
        try {
          const priceElem = element.querySelector(selector);
          if (priceElem?.textContent?.trim()) {
            price = priceElem.textContent.trim();
            break;
          }
        } catch (e) { continue; }
      }
      
      // 가격 패턴 찾기 (다양한 통화 지원)
      if (!price) {
        const pricePatterns = [
          /[₩￦][\d,]+/,                    // 원화
          /[\d,]+\s*원/,                     // 한국 원
          /KRW\s*[\d,]+/i,                  // KRW
          /\$[\d,.]+/,                       // 달러
          /USD\s*[\d,.]+/i,                 // USD
          /€[\d,.]+/,                        // 유로
          /EUR\s*[\d,.]+/i,                 // EUR
          /£[\d,.]+/,                        // 파운드
          /GBP\s*[\d,.]+/i,                 // GBP
          /¥[\d,]+/,                         // 엔/위안
          /[\d,]+\s*(?:円|元)/,              // 일본엔/중국위안
        ];
        
        for (const pattern of pricePatterns) {
          const match = element.textContent?.match(pattern);
          if (match) {
            price = match[0];
            break;
          }
        }
      }
      
      // URL 추출
      let url = window.location.href;
      const linkElem = element.tagName === 'A' ? element : element.querySelector('a');
      if (linkElem?.href) {
        url = linkElem.href;
      }
      
      // 이미지 추출
      let image = null;
      const imgElem = element.querySelector('img');
      if (imgElem?.src) {
        image = imgElem.src;
      }
      
      return { name, price, url, image, keyword };
      
    } catch (error) {
      console.error('[Monitor] 제품 정보 추출 오류:', error);
      return null;
    }
  }
  
  /**
   * 페이지 스캔 후 결과 전송
   */
  function scanAndReport() {
    console.log('[Monitor] ========== 페이지 스캔 시작 ==========');
    
    const { targetProducts, allProductNames } = scanForProducts();
    
    try {
      chrome.runtime.sendMessage({
        type: 'PAGE_LOADED',
        url: window.location.href,
        timestamp: new Date().toISOString(),
        productCount: allProductNames.length
      });
    } catch (e) {}
    
    if (targetProducts.length > 0) {
      console.log(`[Monitor] 🎉 ${targetProducts.length}개의 타겟 제품 발견!`);
      
      try {
        chrome.runtime.sendMessage({
          type: 'PRODUCTS_FOUND',
          products: targetProducts,
          allProductNames: allProductNames
        });
      } catch (e) {}
    } else {
      console.log('[Monitor] 타겟 제품 없음, 항목 목록 전송');
      
      try {
        chrome.runtime.sendMessage({
          type: 'PAGE_SCANNED',
          allProductNames: allProductNames
        });
      } catch (e) {}
    }
    
    console.log('[Monitor] ========== 스캔 완료 ==========');
  }
  
  /**
   * "더보기" 버튼 클릭 (범용)
   */
  async function loadAllProducts() {
    console.log('[Monitor] 📦 모든 항목 로드 시작...');
    
    let clickCount = 0;
    const maxClicks = 20;
    
    while (clickCount < maxClicks) {
      const loadMoreBtn = findLoadMoreButton();
      
      if (!loadMoreBtn) {
        console.log('[Monitor] ✅ 모든 항목 로드 완료 (버튼 없음)');
        break;
      }
      
      const rect = loadMoreBtn.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        console.log('[Monitor] ✅ 모든 항목 로드 완료 (버튼 숨김)');
        break;
      }
      
      console.log(`[Monitor] 🖱️ "더보기" 버튼 클릭 (${clickCount + 1}회)`);
      
      try {
        loadMoreBtn.click();
        clickCount++;
        await new Promise(resolve => setTimeout(resolve, 1500));
      } catch (e) {
        console.log('[Monitor] 버튼 클릭 실패:', e);
        break;
      }
    }
    
    console.log(`[Monitor] 📦 항목 로드 완료 - 총 ${clickCount}회 클릭`);
  }
  
  /**
   * "더보기" 버튼 찾기 (범용)
   */
  function findLoadMoreButton() {
    const selectors = [
      'button', 'a', '[role="button"]',
      '.load-more', '[class*="load-more"]', '[class*="loadMore"]',
      '[class*="show-more"]', '[class*="showMore"]',
      '[class*="view-more"]', '[class*="viewMore"]',
      '[class*="more-btn"]', '[class*="moreBtn"]'
    ];
    
    const buttonTexts = [
      // 한국어
      '더 많은 상품 보기', '더보기', '더 보기', '상품 더보기', '모두 보기',
      '더 불러오기', '결과 더보기', '상품 더 불러오기',
      // 영어
      'load more', 'show more', 'view more', 'see more', 
      'see all', 'view all', 'load more products',
      // 일본어
      'もっと見る', '続きを見る',
      // 중국어
      '查看更多', '加载更多'
    ];
    
    for (const selector of selectors) {
      try {
        const elements = document.querySelectorAll(selector);
        
        for (const el of elements) {
          const text = el.textContent?.trim().toLowerCase() || '';
          
          for (const btnText of buttonTexts) {
            if (text.includes(btnText.toLowerCase())) {
              return el;
            }
          }
        }
      } catch (e) { continue; }
    }
    
    return null;
  }
  
  /**
   * 초기화
   */
  async function init() {
    await loadKeywords();
    
    if (document.readyState === 'complete') {
      setTimeout(async () => {
        await loadAllProducts();
        scanAndReport();
      }, 2000);
    } else {
      window.addEventListener('load', async () => {
        setTimeout(async () => {
          await loadAllProducts();
          scanAndReport();
        }, 2000);
      });
    }
    
    // 무한 스크롤 대응
    let scrollTimeout;
    window.addEventListener('scroll', () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        const { targetProducts, allProductNames } = scanForProducts();
        if (targetProducts.length > 0) {
          try {
            chrome.runtime.sendMessage({
              type: 'PRODUCTS_FOUND',
              products: targetProducts,
              allProductNames: allProductNames
            });
          } catch (e) {}
        }
      }, 1000);
    });
  }
  
  // 키워드 변경 감지
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.targetKeywords) {
      TARGET_KEYWORDS = changes.targetKeywords.newValue || [];
      console.log('[Monitor] 키워드 업데이트됨:', TARGET_KEYWORDS.join(', '));
    }
  });
  
  init();
  
})();
