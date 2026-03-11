// ==UserScript==
// @name         Boss直聘自动沟通助手
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  批量投递简历的小插件啊
// @author       Assistant
// @match        *://www.zhipin.com/web/geek/jobs*
// @grant        GM_addStyle
// @grant        GM_notification
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_listValues
// @grant        GM_deleteValue
// ==/UserScript==

(function() {
    'use strict';

    const getFormattedTime = () => {
        const now = new Date();
        return now.getFullYear() + '-' + 
                String(now.getMonth() + 1).padStart(2, '0') + '-' + 
                String(now.getDate()).padStart(2, '0') + '_' + 
                String(now.getHours()).padStart(2, '0') + '-' + 
                String(now.getMinutes()).padStart(2, '0') + '-' + 
                String(now.getSeconds()).padStart(2, '0');
    };

    let isRunning = false;
    let processedCount = 0;

    // --- 存储管理 (GM_getValue/GM_setValue) ---
    const DB = {
        async set(key, value) {
            GM_setValue(key, JSON.stringify(value));
        },

        async get(key, defaultValue) {
            const val = GM_getValue(key);
            if (val === undefined) return defaultValue;
            try {
                return JSON.parse(val);
            } catch (e) {
                return val;
            }
        },

        async addLog(company, jobName, workExperience, status, jobDetail = '-', jobUrl = '') {
            try {
                const logs = await this.get('boss_logs', []);
                const recordTime = getFormattedTime();
                const newLog = { company, jobName, workExperience, status, recordTime, jobDetail, jobUrl, id: Date.now() };
                logs.unshift(newLog);
                // 限制存储 1000 条日志
                if (logs.length > 1000) logs.pop();
                await this.set('boss_logs', logs);
            } catch (e) { console.error('保存日志失败:', e); }
        },

        async getLogs(limit = 50) {
            try {
                const logs = await this.get('boss_logs', []);
                return logs.slice(0, limit);
            } catch (e) { 
                console.error('获取日志失败:', e); 
                return [];
            }
        },

        async clearLogs() {
            try {
                await this.set('boss_logs', []);
            } catch (e) { console.error('清空日志失败:', e); }
        },

        async getAllData() {
            try {
                const keys = GM_listValues();
                const allData = {};
                for (const key of keys) {
                    if (key.startsWith('boss_')) {
                        allData[key] = await this.get(key);
                    }
                }
                return allData;
            } catch (e) {
                console.error('获取所有数据失败:', e);
                return {};
            }
        },

        async clearAllData() {
            try {
                const keys = GM_listValues();
                for (const key of keys) {
                    if (key.startsWith('boss_')) {
                        GM_deleteValue(key);
                    }
                }
            } catch (e) {
                console.error('清空所有数据失败:', e);
            }
        }
    };

    // 添加控制面板样式
    GM_addStyle(`
        #boss-helper-panel {
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 9999;
            background: #fff;
            border: 1px solid #00d7c6;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            width: 400px;
            max-height: 90vh;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            transition: height 0.3s ease;
        }
        #panel-header {
            background: #00d7c6;
            color: white;
            padding: 10px 15px;
            cursor: move;
            display: flex;
            justify-content: space-between;
            align-items: center;
            user-select: none;
            flex-shrink: 0;
        }
        #panel-header h3 { margin: 0; font-size: 16px; color: white; border: none; }
        #toggle-panel-btn {
            background: rgba(255,255,255,0.2);
            border: none;
            color: white;
            width: 24px;
            height: 24px;
            border-radius: 4px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: bold;
            font-size: 18px;
        }
        #toggle-panel-btn:hover { background: rgba(255,255,255,0.3); }
        .panel-content { 
            padding: 15px;
            overflow-y: auto; 
            flex-grow: 1; 
            display: block;
        }
        #boss-helper-panel.collapsed { height: 42px !important; }
        #boss-helper-panel.collapsed .panel-content { display: none; }
        .panel-content::-webkit-scrollbar { width: 4px; }
        .panel-content::-webkit-scrollbar-thumb { background: #00d7c6; border-radius: 2px; }
        .boss-btn {
            width: 100%;
            padding: 8px;
            margin-bottom: 8px;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            font-weight: bold;
            transition: background 0.3s;
            flex-shrink: 0;
        }
        #start-btn { background: #00d7c6; color: white; }
        #start-btn:hover { background: #00b3a5; }
        #stop-btn { background: #ff4d4f; color: white; }
        #stop-btn:hover { background: #d9363e; }
        #download-btn { background: #1890ff; color: white; }
        #download-btn:hover { background: #40a9ff; }
        #clear-btn { background: #8c8c8c; color: white; }
        #clear-btn:hover { background: #595959; }
        #status-info { font-size: 12px; color: #666; margin-top: 10px; border-top: 1px solid #eee; padding-top: 8px; }
        #filter-container { margin: 10px 0; border-top: 1px solid #eee; padding-top: 8px; }
        .filter-section { margin-bottom: 8px; }
        #filter-input { 
            width: 100%; 
            padding: 5px; 
            font-size: 12px; 
            border: 1px solid #ddd; 
            border-radius: 4px; 
            box-sizing: border-box;
        }
        .exp-filter-list {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 4px;
            margin-top: 5px;
        }
        .exp-item {
            font-size: 11px;
            display: flex;
            align-items: center;
            gap: 4px;
            color: #666;
            cursor: pointer;
        }
        .exp-item input { margin: 0; cursor: pointer; }
        #company-info { 
            font-size: 13px; 
            color: #333; 
            margin: 10px 0; 
            padding: 8px; 
            background: #f9f9f9; 
            border-radius: 4px;
            min-height: 40px;
            line-height: 1.5;
        }
        .info-label { color: #999; font-size: 11px; }
        #log-container { 
            margin-top: 10px; 
            border-top: 1px solid #eee; 
            padding-top: 8px; 
            font-size: 11px;
        }
        .log-item {
            margin-bottom: 6px;
            padding: 6px 8px;
            background: #fdfdfd;
            border-radius: 4px;
            border-left: 4px solid #ddd;
            display: grid;
            grid-template-columns: 45px 1fr 65px 65px;
            align-items: center;
            gap: 8px;
            font-size: 11px;
            line-height: 1.4;
            box-shadow: 0 1px 3px rgba(0,0,0,0.05);
        }
        .log-time { color: #999; font-family: monospace; }
        .log-main { 
            white-space: nowrap; 
            overflow: hidden; 
            text-overflow: ellipsis; 
            color: #333;
        }
        .log-company { font-weight: bold; color: #000; }
        .log-detail { color: #888; font-size: 10px; margin-left: 2px; }
        .log-jobName { color: #555; }
        .log-workExperience { 
            color: #666; 
            text-align: center; 
            background: #eee; 
            border-radius: 3px; 
            padding: 1px 0;
            font-size: 10px;
        }
        .log-status { 
            font-weight: bold; 
            text-align: right;
            white-space: nowrap;
        }
        .log-success { border-left-color: #00d7c6; background: #f0fdfc; }
        .log-success .log-status { color: #00b3a5; }
        .log-skip { border-left-color: #faad14; background: #fffcf5; }
        .log-skip .log-status { color: #d48806; }
        .log-filter { border-left-color: #ff4d4f; background: #fff1f0; }
        .log-filter .log-status { color: #cf1322; }
    `);

    // --- UI 初始化 ---
    async function initUI() {
        // 创建控制面板
        const panel = document.createElement('div');
        panel.id = 'boss-helper-panel';
        
        // 恢复保存的状态
        const savedPos = await DB.get('boss_panel_pos', { top: '20px', right: '20px' });
        panel.style.top = savedPos.top;
        if (savedPos.left) {
            panel.style.left = savedPos.left;
            panel.style.right = 'auto';
        } else {
            panel.style.right = savedPos.right;
        }
        if (await DB.get('boss_panel_collapsed', false)) {
            panel.classList.add('collapsed');
        }

        panel.innerHTML = `
            <div id="panel-header">
                <h3>Boss 助手</h3>
                <button id="toggle-panel-btn">_</button>
            </div>
            <div class="panel-content">
                <button id="start-btn" class="boss-btn">开始自动沟通</button>
                <button id="stop-btn" class="boss-btn" style="display:none;">停止运行</button>
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px;">
                    <button id="download-btn" class="boss-btn">导出 JSON</button>
                    <button id="excel-btn" class="boss-btn" style="background: #52c41a; color: white;">导出 Excel</button>
                    <button id="clear-btn" class="boss-btn">清空</button>
                </div>
                <div id="filter-container">
                    <div class="filter-section">
                        <div class="info-label">运行模式:</div>
                        <div class="exp-filter-list">
                            <label class="exp-item" style="width: 100%;"><input type="checkbox" id="collect-only-chk">只采集信息 (不投递/不沟通)</label>
                        </div>
                    </div>
                    <div class="filter-section">
                        <div class="info-label">屏蔽公司关键词 (逗号分隔):</div>
                        <input type="text" id="filter-input" placeholder="例如: 某某公司,外包">
                    </div>
                    <div class="filter-section">
                        <div class="info-label">沟通经验等级 (只投递勾选项):</div>
                        <div class="exp-filter-list" id="exp-filter-list">
                            <label class="exp-item"><input type="checkbox" value="在校/应届">在校/应届</label>
                            <label class="exp-item"><input type="checkbox" value="1年以内">1年以内</label>
                            <label class="exp-item"><input type="checkbox" value="1-3年">1-3年</label>
                            <label class="exp-item"><input type="checkbox" value="3-5年">3-5年</label>
                            <label class="exp-item"><input type="checkbox" value="5-10年">5-10年</label>
                            <label class="exp-item"><input type="checkbox" value="经验不限">经验不限</label>
                            <label class="exp-item"><input type="checkbox" value="其他">其他</label>
                        </div>
                    </div>
                    <div class="filter-section">
                        <div class="info-label">日志记录设置 (勾选则保存):</div>
                        <div class="exp-filter-list" id="log-record-filters">
                            <label class="exp-item"><input type="checkbox" id="log-sent-chk" checked>记录已发送</label>
                            <label class="exp-item"><input type="checkbox" id="log-skip-chk" checked>记录跳过</label>
                            <label class="exp-item"><input type="checkbox" id="log-filtered-chk" checked>记录已屏蔽</label>
                        </div>
                    </div>
                </div>
                <div id="company-info">
                    <div class="info-label">当前公司:</div>
                    <div id="cur-company">-</div>
                    <div class="info-label" style="margin-top:4px;">当前职位:</div>
                    <div id="cur-job">-</div>
                    <div class="info-label" style="margin-top:4px;">职位经验:</div>
                    <div id="cur-exp">-</div>
                    <div class="info-label" style="margin-top:4px;">投递状态:</div>
                    <div id="delivery-status" style="font-weight:bold;">-</div>
                </div>
                <div id="status-info">状态: 未运行 | 已处理: 0</div>
                <div id="log-container">
                    <div class="info-label" style="margin-bottom:5px;">沟通记录:</div>
                    <div id="log-list"></div>
                </div>
            </div>
        `;
        document.body.appendChild(panel);

        const startBtn = document.getElementById('start-btn');
        const stopBtn = document.getElementById('stop-btn');
        const downloadBtn = document.getElementById('download-btn');
        const excelBtn = document.getElementById('excel-btn');
        const clearBtn = document.getElementById('clear-btn');
        const statusInfo = document.getElementById('status-info');
        const curCompany = document.getElementById('cur-company');
        const curJob = document.getElementById('cur-job');
        const curExp = document.getElementById('cur-exp');
        const deliveryStatus = document.getElementById('delivery-status');
        const filterInput = document.getElementById('filter-input');
        const expFilterList = document.getElementById('exp-filter-list');
        const logRecordFilters = document.getElementById('log-record-filters');
        const logList = document.getElementById('log-list');
        const header = document.getElementById('panel-header');
        const togglePanelBtn = document.getElementById('toggle-panel-btn');

        // 1. 隐藏/显示功能
        togglePanelBtn.addEventListener('click', async () => {
            const isCollapsed = panel.classList.toggle('collapsed');
            togglePanelBtn.innerText = isCollapsed ? '□' : '_';
            await DB.set('boss_panel_collapsed', isCollapsed);
        });
        if (panel.classList.contains('collapsed')) togglePanelBtn.innerText = '□';

        // 2. 拖动功能
        let isDragging = false;
        let offset = { x: 0, y: 0 };

        header.addEventListener('mousedown', (e) => {
            isDragging = true;
            offset = {
                x: e.clientX - panel.offsetLeft,
                y: e.clientY - panel.offsetTop
            };
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            let left = e.clientX - offset.x;
            let top = e.clientY - offset.y;
            const maxLeft = window.innerWidth - panel.offsetWidth;
            const maxTop = window.innerHeight - (panel.classList.contains('collapsed') ? 42 : panel.offsetHeight);
            left = Math.max(0, Math.min(left, maxLeft));
            top = Math.max(0, Math.min(top, maxTop));
            panel.style.left = left + 'px';
            panel.style.top = top + 'px';
            panel.style.right = 'auto';
        });

        document.addEventListener('mouseup', async () => {
            if (isDragging) {
                isDragging = false;
                await DB.set('boss_panel_pos', { 
                    top: panel.style.top, 
                    right: panel.style.right,
                    left: panel.style.left
                });
            }
        });

        // 加载保存的屏蔽词
        const collectOnlyChk = document.getElementById('collect-only-chk');
        collectOnlyChk.checked = await DB.get('boss_collect_only', false);
        collectOnlyChk.addEventListener('change', async () => {
            await DB.set('boss_collect_only', collectOnlyChk.checked);
        });

        filterInput.value = await DB.get('boss_filter_keywords', '');
        filterInput.addEventListener('change', async () => {
            await DB.set('boss_filter_keywords', filterInput.value);
        });

        // 加载保存的经验屏蔽
        const savedExpFilters = await DB.get('boss_exp_filters', []);
        expFilterList.querySelectorAll('input').forEach(input => {
            if (savedExpFilters.includes(input.value)) {
                input.checked = true;
            }
            input.addEventListener('change', async () => {
                const currentFilters = Array.from(expFilterList.querySelectorAll('input:checked')).map(i => i.value);
                await DB.set('boss_exp_filters', currentFilters);
            });
        });

        // 加载保存的日志筛选设置
        const logSettings = await DB.get('boss_log_record_settings', { sent: true, skip: true, filtered: true });
        document.getElementById('log-sent-chk').checked = logSettings.sent;
        document.getElementById('log-skip-chk').checked = logSettings.skip;
        document.getElementById('log-filtered-chk').checked = logSettings.filtered;

        const saveLogSettings = async () => {
            const settings = {
                sent: document.getElementById('log-sent-chk').checked,
                skip: document.getElementById('log-skip-chk').checked,
                filtered: document.getElementById('log-filtered-chk').checked
            };
            await DB.set('boss_log_record_settings', settings);
        };
        logRecordFilters.querySelectorAll('input').forEach(chk => {
            chk.addEventListener('change', saveLogSettings);
        });

        // 加载历史日志
        const historyLogs = await DB.getLogs(50);
        historyLogs.reverse().forEach(log => {
            renderLogItem(log.company, log.jobName, log.workExperience, log.status, log.recordTime, log.jobDetail || '-');
        });

        const updateStatus = (msg) => {
            statusInfo.innerText = `状态: ${msg} | 已处理: ${processedCount}`;
        };

        const updateCompanyInfo = async (company, jobName, workExperience = '-', status = '-', jobDetail = '-', jobUrl = '') => {
            curCompany.innerText = company || '-';
            curJob.innerText = jobName || '-';
            curExp.innerText = workExperience || '-';
            deliveryStatus.innerText = status;
            if (status === '已屏蔽') deliveryStatus.style.color = '#ff4d4f';
            else if (status === '已发送' || status === '已采集') deliveryStatus.style.color = '#00d7c6';
            else if (status.includes('跳过')) deliveryStatus.style.color = '#faad14';
            else deliveryStatus.style.color = '#333';
            
            // 日志保存规则筛选
            const isLogSent = document.getElementById('log-sent-chk').checked;
            const isLogSkip = document.getElementById('log-skip-chk').checked;
            const isLogFiltered = document.getElementById('log-filtered-chk').checked;

            let shouldLog = false;
            if ((status === '已发送' || status === '已采集') && isLogSent) shouldLog = true;
            else if (status.includes('跳过') && isLogSkip) shouldLog = true;
            else if (status === '已屏蔽' && isLogFiltered) shouldLog = true;
            else if (status === '沟通上限') shouldLog = true; // 沟通上限强制记录

            if (shouldLog) {
                await addLog(company, jobName, workExperience, status, jobDetail, jobUrl);
            }
        };

        const addLog = async (company, jobName, workExperience, status, jobDetail = '-', jobUrl = '') => {
            const recordTime = getFormattedTime();
            await DB.addLog(company, jobName, workExperience, status, jobDetail, jobUrl);
            renderLogItem(company, jobName, workExperience, status, recordTime, jobDetail, jobUrl);
        };

        function renderLogItem(company, jobName, workExperience, status, recordTime, jobDetail = '-', jobUrl = '') {
            const item = document.createElement('div');
            item.className = 'log-item';
            if (status === '已投递' || status === '已发送' || status === '已采集') item.classList.add('log-success');
            else if (status.includes('跳过') || status === '已沟通') item.classList.add('log-skip');
            else if (status === '已屏蔽') item.classList.add('log-filter');
            
            let jobNameHtml = jobName;
            if (jobUrl) {
                jobNameHtml = `<a href="${jobUrl}" target="_blank" style="text-decoration:none; color:inherit;">${jobName}</a>`;
            }

            item.innerHTML = `
                <div class="log-time">${recordTime}</div>
                <div class="log-main" title="${company} - ${jobName} (${jobDetail})">
                    <span class="log-company">${company}</span>
                    <span class="log-jobName">- ${jobNameHtml}</span>
                </div>
                <div class="log-workExperience">${workExperience}</div>
                <div class="log-status">${status}</div>
            `;
            logList.insertBefore(item, logList.firstChild);
            if (logList.children.length > 50) {
                logList.removeChild(logList.lastChild);
            }
        }

        const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        async function runAutomation() {
            const processedCardIds = new Set();
            // 加载已处理的 URL
            const allLogs = await DB.get('boss_logs', []);
            const processedJobUrls = new Set(allLogs.map(l => l.jobUrl).filter(u => u));

            while (isRunning) {
                const jobCards = document.querySelectorAll('.job-card-box');
                let newCardsFound = false;
                for (let i = 0; i < jobCards.length; i++) {
                    if (!isRunning) break;
                    const card = jobCards[i];
                    const cardId = card.getAttribute('data-jobid') || card.innerText.substring(0, 50);
                    if (processedCardIds.has(cardId)) continue;
                    newCardsFound = true;
                    processedCardIds.add(cardId);
                    
                    const companyName = (card.querySelector('.company-name')?.innerText || 
                                         card.querySelector('.company-info a span')?.innerText ||
                                         card.querySelector('.company-info a')?.innerText ||
                                         card.querySelector('div:nth-of-type(2) > a > span')?.innerText) || '未知公司';
                    const jobName = (card.querySelector('.job-name')?.innerText || 
                                      card.querySelector('.job-title')?.innerText) || '未知职位';
                    const jobWorkExperience = card.querySelector('.job-info .tag-list li')?.innerText || 
                                   card.querySelector('.tag-list li')?.innerText ||
                                   card.querySelector('div > ul > li')?.innerText || 
                                   '未知';
                    
                    const filterKeywords = filterInput.value.split(/[,，]/).map(k => k.trim()).filter(k => k);
                    let isFiltered = false;
                    for (const keyword of filterKeywords) {
                        if (companyName && companyName.includes(keyword)) {
                            isFiltered = true;
                            break;
                        }
                    }

                    if (isFiltered) {
                        await updateCompanyInfo(companyName, jobName, jobWorkExperience, '已屏蔽');
                        continue;
                    }

                    const allowedExps = Array.from(expFilterList.querySelectorAll('input:checked')).map(i => i.value);
                    const knownExpTags = ["在校/应届", "1年以内", "1-3年", "3-5年", "5-10年", "经验不限"];
                    
                    if (allowedExps.length > 0) {
                        let isMatch = false;
                        if (allowedExps.includes(jobWorkExperience)) {
                            isMatch = true;
                        } else if (allowedExps.includes('其他') && !knownExpTags.includes(jobWorkExperience)) {
                            isMatch = true;
                        }

                        if (!isMatch) {
                            await updateCompanyInfo(companyName, jobName, jobWorkExperience, '跳过 (经验不符)');
                            continue;
                        }
                    }

                    await updateCompanyInfo(companyName, jobName, jobWorkExperience, '处理中...');
                    updateStatus(`正在处理第 ${i + 1}/${jobCards.length} 个`);

                    try {
                        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        card.click();
                        await sleep(2000);

                        // 1. 提取 URL
                        let jobUrl = '';
                        try {
                            const jobUrlEl = document.querySelector('div#wrap > div:nth-of-type(2) > div:nth-of-type(3) > div > div > div > ul > div:nth-of-type(2) > div > li > div > div > a');
                            if (jobUrlEl) jobUrl = jobUrlEl.href;
                        } catch (e) { console.error('提取 Job URL 失败:', e); }

                        // 2. 判重 (已移除: 不再跳过已采集)
                        // if (jobUrl && processedJobUrls.has(jobUrl)) {
                        //      await updateCompanyInfo(companyName, jobName, jobWorkExperience, '跳过 (已采集)', '-', jobUrl);
                        //      continue;
                        // }
                        if (jobUrl) processedJobUrls.add(jobUrl);

                        // 提取用户指定的新内容
                        let jobDetailInfo = '-';
                        try {
                            const jobDetailEl = document.querySelector('div#wrap > div:nth-of-type(2) > div:nth-of-type(3) > div > div > div:nth-of-type(2) > div > div:nth-of-type(2) > p');
                            if (jobDetailEl) jobDetailInfo = jobDetailEl.innerText.trim();
                        } catch (e) { console.error('提取额外信息失败:', e); }

                        const collectOnly = document.getElementById('collect-only-chk').checked;
                        
                        if (collectOnly) {
                            await updateCompanyInfo(companyName, jobName, jobWorkExperience, '已采集', jobDetailInfo, jobUrl);
                            processedCount++;
                        } else {
                            // 如果未勾选“只采集信息”，则点击指定的按钮
                            try {
                                const customBtn = document.querySelector('div#wrap > div:nth-of-type(2) > div:nth-of-type(3) > div > div > div:nth-of-type(2) > div > div > div:nth-of-type(2) > a:nth-of-type(2)');
                                if (customBtn) {
                                    customBtn.click();
                                    await sleep(1500);
                                }
                            } catch (e) { console.error('点击指定按钮失败:', e); }

                            const chatBtn = document.querySelector('.job-detail-box .op-btn-chat');
                            if (chatBtn && chatBtn.innerText.includes('立即沟通')) {
                                chatBtn.click();
                                await sleep(2000);
                                const cancelBtn = document.querySelector('.greet-boss-dialog .cancel-btn');
                                if (cancelBtn) { cancelBtn.click(); await sleep(1000); }
    
                                const blockDialog = document.querySelector('.chat-block-dialog');
                                if (blockDialog && blockDialog.innerText.includes('今日沟通人数已达上限')) {
                                    GM_notification({ title: 'OopsBoss助手', text: '今日沟通人数已达上限，停止运行' });
                                    await updateCompanyInfo(companyName, jobName, jobWorkExperience, '沟通上限', jobDetailInfo, jobUrl);
                                    stopAutomation();
                                    break;
                                }
                                await updateCompanyInfo(companyName, jobName, jobWorkExperience, '已发送', jobDetailInfo, jobUrl);
                                processedCount++;
                            } else {
                                await updateCompanyInfo(companyName, jobName, jobWorkExperience, '跳过 (已沟通)', jobDetailInfo, jobUrl);
                            }
                        }
                    } catch (err) {
                        console.error('处理卡片出错:', err);
                    }
                    await sleep(1500);
                }
                if (!isRunning) break;
                updateStatus('正在加载更多职位...');
                window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
                await sleep(4000);
                const currentJobCards = document.querySelectorAll('.job-card-box');
                let hasMore = false;
                for (const card of currentJobCards) {
                    const cardId = card.getAttribute('data-jobid') || card.innerText.substring(0, 50);
                    if (!processedCardIds.has(cardId)) { hasMore = true; break; }
                }
                if (!hasMore) {
                    const nextBtn = document.querySelector('.options-pages a.next') || document.querySelector('.pager-next');
                    if (nextBtn && !nextBtn.classList.contains('disabled')) {
                        updateStatus('正在跳转下一页...');
                        nextBtn.click();
                        await sleep(5000);
                    } else {
                        updateStatus('全部处理完毕 (未发现更多)');
                        break;
                    }
                }
            }
            if (isRunning) stopAutomation();
        }

        function startAutomation() {
            isRunning = true;
            processedCount = 0;
            startBtn.style.display = 'none';
            stopBtn.style.display = 'block';
            updateStatus('运行中');
            runAutomation();
        }

        function stopAutomation() {
            isRunning = false;
            startBtn.style.display = 'block';
            stopBtn.style.display = 'none';
            updateStatus('已停止');
        }

        startBtn.addEventListener('click', startAutomation);
        stopBtn.addEventListener('click', stopAutomation);

        downloadBtn.addEventListener('click', async () => {
            try {
                const logs = await DB.get('boss_logs', []);
                if (!logs || logs.length === 0) {
                    alert('当前没有采集记录可导出');
                    return;
                }
                
                const content = JSON.stringify(logs, null, 4);
                const timestamp = getFormattedTime();
                
                const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `boss_jobs_${timestamp}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                
                GM_notification({ title: '导出成功', text: `成功导出 ${logs.length} 条职位数据 (JSON)` });
            } catch (e) {
                console.error('导出 JSON 失败:', e);
                alert('导出失败，请查看控制台。');
            }
        });

        excelBtn.addEventListener('click', async () => {
            try {
                const logs = await DB.get('boss_logs', []);
                if (!logs || logs.length === 0) {
                    alert('当前没有采集记录可导出');
                    return;
                }
                
                // CSV 转换逻辑 (带 BOM 支持 Excel)
                let csvContent = '\uFEFF'; 
                const headers = ["公司", "职位", "经验要求", "状态", "采集时间", "职位详情", "链接"];
                csvContent += headers.join(",") + "\r\n";
                
                logs.forEach(item => {
                    const row = [
                        item.company || '-',
                        item.jobName || '-',
                        item.workExperience || '-',
                        item.status || '-',
                        item.recordTime || '-',
                        `"${(item.jobDetail || '-').replace(/"/g, '""')}"`,
                        item.jobUrl || '-'
                    ];
                    csvContent += row.join(",") + "\r\n";
                });

                const timestamp = getFormattedTime();
                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `boss_jobs_${timestamp}.csv`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                
                GM_notification({ title: '导出成功', text: `成功导出 ${logs.length} 条职位数据 (Excel/CSV)` });
            } catch (e) {
                console.error('导出 Excel 失败:', e);
                alert('导出失败，请查看控制台。');
            }
        });

        clearBtn.addEventListener('click', async () => {
            if (confirm('确定要清除插件的所有内容（包括日志、配置、屏蔽词等）吗？此操作不可恢复，页面将刷新。')) {
                await DB.clearAllData();
                GM_notification({ title: '清理成功', text: '所有数据已清空，正在刷新页面...' });
                setTimeout(() => {
                    location.reload();
                }, 1500);
            }
        });
    }

    // 启动 UI 和数据库
    initUI();

})();
