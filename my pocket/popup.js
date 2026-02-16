let allMedia = [];
let selectedSet = new Set();
let currentFilter = 'video'; 
let currentTabId = null;
let domPairs = []; 

document.addEventListener('DOMContentLoaded', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabId = tab.id;
  
  // 1. СКАНИРУЕМ СТРАНИЦУ (DOM) для поиска связей видео и их превью
  try {
    domPairs = await scanPageForPairs(currentTabId);
  } catch (e) { console.error("Ошибка сканирования:", e); }

  // 2. ЗАПРАШИВАЕМ ДАННЫЕ У BACKGROUND (Только видео)
  chrome.runtime.sendMessage({ action: "getMedia", tabId: currentTabId }, (networkItems) => {
    // Фильтруем на входе, оставляя только видео
    const onlyVideos = (networkItems || []).filter(item => item.type === 'video');
    processItems(onlyVideos);
  });

  // 3. СЛУШАЕМ ПОСТУПЛЕНИЕ НОВЫХ ФАЙЛОВ
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "newItem" && msg.tabId === currentTabId) {
      // Добавляем только если это видео
      if (msg.item.type === 'video') {
        allMedia.unshift({ id: 'vid_' + Math.random(), ...msg.item });
        render(); 
      }
    }
  });
});

// --- ОБРАБОТКА ДАННЫХ ---
function processItems(items) {
  const seen = new Set();
  const filtered = [];
  
  items.reverse().forEach(item => {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      filtered.push({ ...item, id: Math.random().toString(36).substr(2, 9) });
    }
  });
  allMedia = filtered;
  render();
}

// --- DOM СКАНЕР (Поиск связок на странице) ---
async function scanPageForPairs(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: () => {
      const pairs = [];
      const containers = document.querySelectorAll('.upload_popup_tabs_content_item_top');
      containers.forEach(div => {
        const input = div.querySelector('input[data-link]');
        const img = div.querySelector('img.popup_full_img') || div.querySelector('img');
        if (input && img && input.dataset.link && img.src) {
           pairs.push({ video: input.dataset.link, poster: img.src });
        }
      });
      return pairs;
    }
  });
  return results[0]?.result || [];
}

// --- ПОИСК ОБЛОЖКИ ДЛЯ ВИДЕО ---
function findThumbnailForVideo(videoItem) {
  const vidUrl = videoItem.url;
  // Поиск прямой связи из DOM
  const match = domPairs.find(p => vidUrl.includes(p.video) || p.video.includes(vidUrl));
  return match ? match.poster : null;
}

// --- ОТРИСОВКА ---
function render() {
  const grid = document.getElementById('grid');
  document.getElementById('totalCount').innerText = allMedia.length;
  grid.innerHTML = '';

  if (allMedia.length === 0) {
    grid.innerHTML = `<div class="empty-state">Видео не найдены. Нажмите Play на сайте.</div>`;
    return;
  }

  allMedia.forEach(item => {
    const card = document.createElement('div');
    card.className = `card ${selectedSet.has(item.id) ? 'selected' : ''}`;
    
    let sizeLabel = item.size > 0 ? (item.size / 1048576).toFixed(1) + ' MB' : 'VIDEO';
    let ext = item.url.split('.').pop().split(/[#?]/)[0].toUpperCase();
    if (ext.length > 4) ext = 'MP4';

    const thumb = findThumbnailForVideo(item);
    const visualContent = thumb 
      ? `<img src="${thumb}"><div class="video-fallback" style="background:rgba(0,0,0,0.2)">▶</div>`
      : `<div class="video-fallback">▶ VIDEO</div>`;

    card.innerHTML = `
      <div class="card-content">
        ${visualContent}
        <div class="card-info-bar">
          <span class="tag ext">${ext}</span>
          <span class="tag size">${sizeLabel}</span>
        </div>
      </div>
    `;

    card.onclick = () => {
      if (selectedSet.has(item.id)) {
        selectedSet.delete(item.id);
        card.classList.remove('selected');
      } else {
        selectedSet.add(item.id);
        card.classList.add('selected');
      }
      updateBtn();
    };
    grid.appendChild(card);
  });
  updateBtn();
}

function updateBtn() {
  const btn = document.getElementById('download');
  btn.disabled = selectedSet.size === 0;
  btn.innerText = `СКАЧАТЬ ВИДЕО (${selectedSet.size})`;
}

// --- СКАЧИВАНИЕ ---
document.getElementById('download').onclick = () => {
  const toDownload = allMedia.filter(i => selectedSet.has(i.id));
  toDownload.forEach(item => {
    let filename = item.url.split('/').pop().split(/[#?]/)[0];
    filename = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!filename.includes('.')) filename += '.mp4';
    chrome.downloads.download({ url: item.url, filename: `MediaFlow_Video/${filename}` });
  });
};

// --- ВЫБРАТЬ ВСЁ ---
document.getElementById('selectAll').onclick = () => {
  const allSelected = allMedia.every(i => selectedSet.has(i.id));
  allMedia.forEach(i => {
    if (allSelected) selectedSet.delete(i.id);
    else selectedSet.add(i.id);
  });
  render();
};