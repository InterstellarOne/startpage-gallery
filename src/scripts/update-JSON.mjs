import fs from "fs";
import path from "path";

const targetDir = "src/content/startpages";
const chromeStatsKey = process.env.CHROME_STATS_API_KEY;

const files = fs.readdirSync(targetDir);           

async function getREST(url, platform) {
    try {
        const headers = {
            "User-Agent": "startpage-gallery-bot",
            "Accept": "application/vnd.github+json"
        };
        
        let response = "";
        if (platform === "github" && process.env.GITHUB_TOKEN) {
            headers["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
            response = await fetch(url, { headers });
        } else {
            response = await fetch(url);
        }

        
        if (response.status === 404) {
            throw new Error(`Invalid URL ${url}. Did you leave a trailing slash?`);
        }

        if (!response.ok) {
            const errorDetails = await response.text();
            throw new Error(`HTTP ${response.status} fetching release data: ${errorDetails}`);
        }

        const data = await response.json();
        let stars = "";
        let lastUpdated = "";

        switch(platform) {
            case "github":
                stars = data.stargazers_count;
                lastUpdated = Date.parse(data.pushed_at);
                break;
            case "codeberg":
                stars = data.stars_count;
                lastUpdated = Date.parse(data.updated_at);
                break;
            case "gitlab":
                stars = data.star_count;
                lastUpdated = Date.parse(data.last_activity_at);
                break;
            case "firefox": 
                stars = 0;
                lastUpdated = Date.parse(data.last_updated);
                break;
            case "safari":
                stars = 0;
                lastUpdated = Date.parse(data.results?.[0].currentVersionReleaseDate);
                break;
            case "edge":
                stars = 0;
                lastUpdated = Date.parse(data.lastUpdateDate);
                break;
        }

        return [stars, lastUpdated]
         
    } catch (error) {
        console.error("Error:", error);
        return [0, 0];
    }
}                

async function getChromeREST(url) {
    try {

        const response = await fetch(url, {
            headers: {
                "accept": "application/json",
                "x-api-key": chromeStatsKey
            }
        });

        if (response.status === 404) {
            throw new Error("Invalid URL (404)");
        }

        if (!response.ok) throw new Error(`Error fetching release data: ${response.status}`);

        const data = await response.json();

        return Date.parse(data.lastUpdate) || 0;
         
    } catch (error) {
        console.error("Error:", error);
        return 0;
    }
}                

for (const file of files) {
    const filePath = path.resolve(targetDir, file);
    const fileContent = fs.readFileSync(filePath, 'utf8');
    const content = JSON.parse(fileContent);

    const curDate = content.dateUpdated;
    const curStars = content.stars;

    let newDate = 0;
    let newStars = 0;
    let urlPart = "";
    let endpoint = "";
    let data = [];

    if (content.gitLink) {
        const url = new URL(content.gitLink);
        const urlPath = url.pathname.slice(1);

        switch(url.hostname) {
            case "github.com" :
                urlPart = "repos/" + urlPath;
                endpoint = new URL(
                    urlPart,
                    "https://api.github.com/"
                ).href;

                data = await getREST(endpoint, "github");
                newStars = data[0];
                newDate = data[1];

                break;
            case "codeberg.org":
                urlPart = "api/v1/repos/" + urlPath;
                endpoint = new URL(
                    urlPart,
                    "https://codeberg.org/"
                ).href;

                data = await getREST(endpoint, "codeberg");
                newStars = data[0];
                newDate = data[1];

                break;
            case "git.ghomistty.com":
                urlPart = "api/v1/repos/" + urlPath;
                endpoint = new URL(
                    urlPart,
                    "https://git.ghomistty.com/"
                ).href;

                data = await getREST(endpoint, "codeberg");
                newStars = data[0];
                newDate = data[1];

                break;
            case "gitlab.com":
                urlPart = "api/v4/projects/" + encodeURIComponent(urlPath);
                endpoint = new URL(
                    urlPart,
                    "https://gitlab.com/"
                ).href;

                data = await getREST(endpoint, "gitlab");
                newStars = data[0];
                newDate = data[1];
                
                break;
            default:
                console.error(`Unidentified hostname ${url}`);
        }
    } else if (content.firefoxLink) {
        const url = new URL(content.firefoxLink);
        const pathname = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname;
        const segments = pathname.split("/")
        const urlPath = segments[segments.length - 1];
        urlPart = "api/v5/addons/addon/" + urlPath;
        endpoint = new URL(
            urlPart,
            "https://addons.mozilla.org/"
        ).href;

        data = await getREST(endpoint, "firefox");
        newDate = data[1];

    } else if (content.safariLink) { 
        const url = new URL(content.safariLink);
        const pathname = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname;
        const segments = pathname.split("/")
        const urlPath = segments[segments.length - 1].slice(2);
        urlPart = "lookup?id=" + urlPath;
        endpoint = new URL(
            urlPart,
            "https://itunes.apple.com/"
        ).href;

        data = await getREST(endpoint, "safari");
        newDate = data[1];
    } else if (content.edgeLink) {
        const url = new URL(content.edgeLink);
        const pathname = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname;
        const segments = pathname.split("/")
        const urlPath = segments[segments.length - 1];
        urlPart = "addons/api/v1/catalog/" + urlPath;
        endpoint = new URL(
            urlPart,
            "https://microsoftedge.microsoft.com/"
        ).href;
        data = await getREST(endpoint, "edge");    
        newDate = data[1];
    } else if (content.chromeLink) {
        const url = new URL(content.chromeLink);
        const pathname = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname;
        const segments = pathname.split("/")
        const urlPath = segments[segments.length - 1];
        urlPart = "api/detail?id=" + urlPath;
        endpoint = new URL(
            urlPart,
            "https://chrome-stats.com/"
        ).href

        data = await getChromeREST(endpoint);
        if (data) newDate = data;
    } else {
        console.error("Cannot parse file", content.title)
    }

    if (newStars !== 0 && newStars !== curStars && content.stars !== undefined && data[0] !== null) {
        content.stars = newStars;
        console.log("Updated star count of", content.title)
    } else if (content.stars == undefined){
        console.log("No star attribute found for", content.title)
    }

    if (newDate > curDate) {
        content.dateUpdated = newDate;
        console.log("Updated date of", content.title);
    }

    fs.writeFileSync(filePath, JSON.stringify(content, null, 2));
}        