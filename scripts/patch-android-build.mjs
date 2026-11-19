import fs from 'node:fs';
import path from 'node:path';

const targetFile = process.argv[2] || path.join('apps', 'mobile', 'android', 'build.gradle');
if (!fs.existsSync(targetFile)) {
  console.error(`File not found: ${targetFile}`);
  process.exit(1);
}

let content = fs.readFileSync(targetFile, 'utf8');

// 1. 替换 kotlinVersion 默认值为 1.9.25
content = content.replace(/kotlinVersion = .*/g, "kotlinVersion = '1.9.25'");

// 2. 注入 Compose 编译器兼容检查豁免
const hook = `
allprojects {
    tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
        kotlinOptions {
            freeCompilerArgs += [
                "-P",
                "plugin:androidx.compose.compiler.plugins.kotlin:suppressKotlinVersionCompatibilityCheck=true"
            ]
        }
    }
}
`;

if (!content.includes('suppressKotlinVersionCompatibilityCheck')) {
  content += `\n${hook}\n`;
}

fs.writeFileSync(targetFile, content, 'utf8');
console.log(`✅ Successfully patched ${targetFile} with Kotlin 1.9.25 and Compose compatibility flag.`);
