const TARGET_URL_TO_PARSE = 'https://edu.rosdistant.ru/my/study/';
const TARGET_DISPLAY_URL = 'https://edu.rosdistant.ru/my/';

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.url.startsWith(TARGET_DISPLAY_URL)) {
        console.log(`[Background] Detected load event for ${TARGET_DISPLAY_URL} in tab ${tabId}. Starting data fetch from url/2...`);
        fetchAndParseData(tabId);
    }
}, { url: [{ urlPrefix: TARGET_DISPLAY_URL }] });

browser.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'REFRESH_COURSE_DATA' && msg.tabId) {
        fetchAndParseData(msg.tabId);
    }
});

async function fetchAndParseData(tabId) {
    try {
        const response = await fetch(TARGET_URL_TO_PARSE);
        if (!response.ok) {
            console.error(`[Background] Fetch failed. Status: ${response.status} for URL: ${TARGET_URL_TO_PARSE}`);
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const htmlText = await response.text();

        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlText, 'text/html');

        const courseElements = doc.querySelectorAll('.mycourses.row-fluid');
        const structuredData = [];

        courseElements.forEach(courseElement => {
            const nameElement = courseElement.querySelector('.coursename a');
            const subjectName = nameElement ? nameElement.textContent.trim() : 'Название предмета не найдено';

            const scoreRankElements = courseElement.querySelectorAll('.rank.span2');
            let score = 0;

            if (scoreRankElements.length >= 2) {
                const scoreElement = scoreRankElements[scoreRankElements.length - 1];
                if (scoreElement) {
                    let scoreText = scoreElement.textContent;

                    const scoreMatch = scoreText.match(/(\d+)/g);

                    score = scoreMatch ? parseInt(scoreMatch[scoreMatch.length - 1], 10) : 0;
                }
            }

            if (subjectName !== 'Название предмета не найдено' && scoreRankElements.length >= 2) {
                structuredData.push({
                    subject: subjectName,
                    score: score
                });
            }
        });

        console.log('[Background] Parsed Course Data:', structuredData);

        browser.tabs.sendMessage(tabId, {
            action: "UPDATE_COURSE_DATA",
            data: structuredData
        });

    } catch (error) {
        console.error("[Background] Failed to fetch or parse data from url/2:", error);
    }
}
