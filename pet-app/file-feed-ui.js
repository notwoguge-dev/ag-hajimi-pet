(() => {
  const code = /\.(?:[cm]?[jt]sx?|py|c|cpp|h|hpp|cs|java|go|rs|swift|rb|php|sql|sh|ps1|m|v|sv|ino|html|css|json|ya?ml|toml)$/i;
  const lines = [
    [/\.pdf$/i, '唔… PDF 太硬啦，嘎嘣嘎嘣啃不动喵！', '📕'],
    [code, '好香的代码味！嚼嚼，今天也要高效干活喵！', '💻'],
    [/\.(?:png|jpe?g|gif|webp|bmp|svg)$/i, '哇！彩虹口味的小饼干，啊呜~ 🎨', '🖼️'],
    [/\.(?:zip|rar|7z|tar|gz)$/i, '一大包零食！慢慢拆开吃喵~', '📦'],
    [/\.(?:docx?|pptx?|xlsx?|csv|txt|md)$/i, '知识的味道！嚼嚼嚼，脑袋在发光喵~', '📄'],
  ];
  function classify(files) {
    if (files.length > 1) return ['哇！文件自助餐开张啦，啊呜啊呜~', '📦'];
    const match = lines.find(([pattern]) => pattern.test(files[0]?.name || ''));
    return match ? match.slice(1) : ['嗯？神秘口味！让哈基米尝尝喵~', '📄'];
  }
  function bind({ getDropTarget, isSpriteImportOpen, onPickerChange, say, onFeed }) {
    let busy = false;
    let highlighted = null;
    const picker = document.getElementById('file-feed-picker');
    const filename = document.getElementById('file-feed-filename');
    const importOverlay = document.getElementById('drop-overlay');
    const isFileDrag = e => Array.from(e.dataTransfer?.types || []).includes('Files');

    function clearTarget() {
      highlighted?.classList.remove('file-feed-target');
      highlighted = null;
    }

    function hideImportOverlay() {
      importOverlay.style.display = 'none';
    }

    function chooseDestination(files, target) {
      filename.textContent = files.length === 1 ? files[0].name : `${files.length} 个文件`;
      filename.title = files.map(file => file.name).join('\n');
      picker.classList.remove('hidden');
      const rect = target.getBoundingClientRect();
      const width = picker.offsetWidth;
      const height = picker.offsetHeight;
      picker.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + (rect.width - width) / 2))}px`;
      picker.style.top = `${Math.max(8, Math.min(window.innerHeight - height - 8, rect.top + 12))}px`;
      onPickerChange(true);
      say('叼给谁喵？选一个智能体吧！', 2000);
      return new Promise(resolve => {
        const finish = source => {
          picker.classList.add('hidden');
          picker.removeEventListener('click', onClick);
          window.removeEventListener('keydown', onKey, true);
          window.removeEventListener('pointerdown', onOutside, true);
          onPickerChange(false);
          resolve(source);
        };
        const onClick = e => {
          const button = e.target.closest('[data-feed-destination]');
          if (!button || !picker.contains(button)) return;
          e.stopPropagation();
          finish(button.dataset.feedDestination || null);
        };
        const onKey = e => {
          if (e.key !== 'Escape') return;
          e.preventDefault(); e.stopPropagation(); finish(null);
        };
        const onOutside = e => {
          if (picker.contains(e.target)) return;
          e.preventDefault(); e.stopPropagation(); finish(null);
        };
        picker.addEventListener('click', onClick);
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('pointerdown', onOutside, true);
        picker.querySelector('[data-feed-destination="antigravity"]').focus({ preventScroll: true });
      });
    }

    // Capture file drags before any global sprite-import handler can see them.
    // The explicitly opened sprite manager retains its own image drag/drop behavior.
    window.addEventListener('dragover', e => {
      if (!isFileDrag(e) || isSpriteImportOpen()) { clearTarget(); return; }
      e.preventDefault(); e.stopImmediatePropagation(); hideImportOverlay();
      const target = getDropTarget(e);
      e.dataTransfer.dropEffect = target && !busy ? 'copy' : 'none';
      if (!target || busy) { clearTarget(); return; }
      if (highlighted !== target) {
        clearTarget(); highlighted = target;
        target.classList.add('file-feed-target');
        say('啊~ 放到哈基米头上喵！', 1800);
      }
    }, true);
    window.addEventListener('dragleave', e => {
      if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight || !e.relatedTarget) {
        clearTarget();
        if (!isSpriteImportOpen()) hideImportOverlay();
      }
    }, true);
    window.addEventListener('blur', () => { clearTarget(); if (!isSpriteImportOpen()) hideImportOverlay(); });
    window.addEventListener('drop', async e => {
      if (!isFileDrag(e) || isSpriteImportOpen()) return;
      e.preventDefault(); e.stopImmediatePropagation(); clearTarget(); hideImportOverlay();
      const target = getDropTarget(e);
      if (!target) return;
      if (busy) { say('嘴巴还塞满着呢，等一下喵！', 2000); return; }
      const files = Array.from(e.dataTransfer.files);
      if (!files.length) return;
      busy = true;
      const [line, emoji] = classify(files);
      const x = e.clientX, y = e.clientY;
      try {
        const source = await chooseDestination(files, target);
        if (!source) { say('好喵，这口先留着~', 1800); return; }
        const bite = document.createElement('span');
        bite.className = 'file-feed-bite swallow';
        bite.textContent = emoji;
        bite.style.left = `${x}px`; bite.style.top = `${y}px`;
        document.body.append(bite);
        setTimeout(() => bite.remove(), 650);
        await onFeed(files, line, source);
      } catch {
        say('呜… 文件没送进去，再试一次喵！', 2800);
      } finally {
        busy = false;
        clearTarget(); hideImportOverlay();
      }
    }, true);
  }
  window.HajimiFileFeed = { bind, classify };
})();
