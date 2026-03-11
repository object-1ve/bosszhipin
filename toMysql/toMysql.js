/**
 * Boss直聘数据存入MySQL脚本
 * 
 * 依赖安装: npm install mysql2
 */

const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

// --- 1. MySQL 连接配置 (请根据实际情况修改) ---
const dbConfig = {
    host: 'localhost',
    user: 'root',
    password: '123456', // 替换为你的数据库密码
    database: 'object1ve',     // 确保该数据库已创建
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
};

/**
 * --- 2. 时间格式转换工具函数 ---
 * 将 "2026-03-08_15-47-12" 转换为 "2026-03-08 15:47:12"
 */
function convertToMysqlTime(recordTime) {
    if (!recordTime || recordTime === '-') return null;
    try {
        // 替换下划线为空格，后续的横杠替换为冒号
        const [datePart, timePart] = recordTime.split('_');
        if (!timePart) return null;
        const formattedTime = timePart.replace(/-/g, ':');
        return `${datePart} ${formattedTime}`;
    } catch (e) {
        console.error('时间转换失败:', recordTime, e);
        return null;
    }
}

/**
 * --- 3. 核心入库逻辑 ---
 * 使用 REPLACE INTO 确保 ID 重复时自动更新最新状态
 */
async function saveToMysql(jobs) {
    const connection = await mysql.createConnection(dbConfig);
    console.log('--- 成功连接到 MySQL ---');

    let successCount = 0;
    let errorCount = 0;

    const sql = `
        REPLACE INTO boss_jobs (
            id, company, job_name, work_experience, status, 
            record_time, job_detail, job_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const checkSql = `SELECT id FROM boss_jobs WHERE job_detail = ? LIMIT 1`;

    // 如果是单个对象，转为数组处理
    const jobList = Array.isArray(jobs) ? jobs : [jobs];

    for (const job of jobList) {
        try {
            // --- 插入前判断 job_detail 是否有效 ---
            if (!job.jobDetail || job.jobDetail.trim() === '' || job.jobDetail === '-') {
                console.log(`[跳过] 无有效详情: ${job.company} - ${job.jobName}`);
                continue;
            }

            // --- 插入前判断 job_detail 是否已存在 ---
            const [rows] = await connection.execute(checkSql, [job.jobDetail]);
            if (rows.length > 0) {
                console.log(`[跳过] 详情已存在: ${job.company} - ${job.jobName}`);
                continue;
            }

            const params = [
                job.id,
                job.company,
                job.jobName,
                job.workExperience,
                job.status,
                convertToMysqlTime(job.recordTime),
                job.jobDetail,
                job.jobUrl
            ].map(val => val === undefined ? null : val);

            await connection.execute(sql, params);
            successCount++;
            // console.log(`[成功] ${job.company} - ${job.jobName}`);
        } catch (err) {
            errorCount++;
            console.error(`[失败] ${job.company}:`, err.message);
        }
    }

    console.log(`\n处理完毕: 成功 ${successCount} 条, 失败 ${errorCount} 条。`);
    await connection.end();
}

/**
 * --- 4. 核心处理入口 ---
 * 支持处理单个文件或整个目录下的 JSON 文件
 */
async function processPath(targetPath) {
    try {
        if (!fs.existsSync(targetPath)) {
            console.error('路径不存在:', targetPath);
            return;
        }

        const stats = fs.statSync(targetPath);

        if (stats.isFile()) {
            // 处理单个文件
            if (targetPath.endsWith('.json')) {
                console.log(`\n--- 正在处理文件: ${path.basename(targetPath)} ---`);
                const rawData = fs.readFileSync(targetPath, 'utf-8');
                const jobs = JSON.parse(rawData);
                await saveToMysql(jobs);
            }
        } else if (stats.isDirectory()) {
            // 遍历目录
            console.log(`\n--- 正在扫描目录: ${targetPath} ---`);
            const files = fs.readdirSync(targetPath);

            for (const file of files) {
                const fullPath = path.join(targetPath, file);
                const fileStats = fs.statSync(fullPath);

                // 只处理文件且后缀为 .json（忽略大小写），不进入子文件夹
                if (fileStats.isFile() && file.toLowerCase().endsWith('.json')) {
                    console.log(`\n--- 正在处理文件: ${file} ---`);
                    try {
                        const rawData = fs.readFileSync(fullPath, 'utf-8');
                        const jobs = JSON.parse(rawData);
                        await saveToMysql(jobs);
                    } catch (e) {
                        console.error(`处理文件 ${file} 失败:`, e.message);
                    }
                } else if (!fileStats.isFile()) {
                    // console.log(`[跳过目录] ${file}`);
                }
            }
        }
    } catch (err) {
        console.error('处理路径出错:', err);
    }
}

// --- 5. 运行入口 ---
const defaultPath = String.raw`D:\Desktop\boss`;
const targetPath = defaultPath;

if (require.main === module) {
    processPath(targetPath);
}

// 如果你想在其他地方调用这个模块，可以导出它
module.exports = { saveToMysql, convertToMysqlTime, processPath };
