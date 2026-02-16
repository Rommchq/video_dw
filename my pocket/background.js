let mediaStore = {};

// Список расширений для фильтрации
const VIDEO_EXTS = ['mp4', 'm4v', 'webm', 'mov', 'avi', 'm3u8', 'ts', 'm4s', 'mpd'];

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0) return;

    const url = details.url.toLowerCase();
    const headers = details.responseHeaders;
    
    // Ищем тип контента
    const typeHeader = headers.find(h => h.name.toLowerCase() === 'content-type');
    const mime = typeHeader ? typeHeader.value.toLowerCase() : '';
    
    // Ищем размер файла
    const sizeHeader = headers.find(h => h.name.toLowerCase() === 'content-length');
    const size = sizeHeader ? parseInt(sizeHeader.value) : 0;

    // ПРОВЕРКА: Это видео?
    const isVideoMime = mime.includes('video') || mime.includes('mpegurl') || mime.includes('streaming');
    const isVideoExt = VIDEO_EXTS.some(ext => url.split('?')[0].endsWith('.' + ext));
    
    // Исключаем мусор и рекламу
    const isJunk = url.includes('analytics') || url.includes('ads') || url.includes('/ad/') || url.includes('pixel');

    if ((isVideoMime || isVideoExt) && !isJunk) {
      // Игнорируем мелкие фрагменты меньше 300 КБ (реклама и превью)
      if (size > 0 && size < 307200) return;

      const item = {
        url: details.url,
        type: 'video',
        size: size,
        timestamp: Date.now()
      };

      if (!mediaStore[details.tabId]) mediaStore[details.tabId] = [];
      
      // Проверка на дубликаты
      if (!mediaStore[details.tabId].some(m => m.url === item.url)) {
        mediaStore[details.tabId].push(item);
        
        // Обновляем счетчик на иконке (Badge)
        chrome.action.setBadgeText({
          tabId: details.tabId,
          text: mediaStore[details.tabId].length.toString()
        });
        chrome.action.setBadgeBackgroundColor({ color: '#3b82f6', tabId: details.tabId });

        // Отправляем сообщение в popup (если он открыт)
        chrome.runtime.sendMessage({
          action: "newItem",
          tabId: details.tabId,
          item: item
        }).catch(() => {}); 
      }
    }
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

// Очистка при перезагрузке страницы
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    delete mediaStore[tabId];
    chrome.action.setBadgeText({ tabId: tabId, text: '' });
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getMedia") {
    sendResponse(mediaStore[request.tabId] || []);
  }
});