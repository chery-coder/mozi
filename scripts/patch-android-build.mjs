import fs from 'node:fs';
import path from 'node:path';

const rootBuildGradle = path.resolve('apps', 'mobile', 'android', 'build.gradle');
const appBuildGradle = path.resolve('apps', 'mobile', 'android', 'app', 'build.gradle');

// 1. 修补根级 build.gradle
if (fs.existsSync(rootBuildGradle)) {
  let content = fs.readFileSync(rootBuildGradle, 'utf8');
  content = content.replace(/kotlinVersion = .*/g, "kotlinVersion = '1.9.25'");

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
  const shortRnHook = `
// shortRnHook_applied
subprojects { sub ->
    if (sub.name == "expo-modules-core") {
        sub.afterEvaluate {
            def shortRn = new File(rootDir.parentFile, "node_modules/react-native").absolutePath.replace('\\\\', '/')
            if (new File(shortRn).exists()) {
                sub.android.defaultConfig.externalNativeBuild.cmake.arguments.removeAll { it.startsWith("-DREACT_NATIVE_DIR=") }
                sub.android.defaultConfig.externalNativeBuild.cmake.arguments("-DREACT_NATIVE_DIR=\${shortRn}")
                println "✅ 缩短 expo-modules-core CMake REACT_NATIVE_DIR -> \${shortRn}"
            }
        }
    }
}
`;
  if (!content.includes('shortRnHook_applied')) {
    content += `\n${shortRnHook}\n`;
  }
  fs.writeFileSync(rootBuildGradle, content, 'utf8');
  console.log(`✅ Patched root ${rootBuildGradle}`);
}

// 2. 修补 app/build.gradle 自动修正 PackageList.java 导入
if (fs.existsSync(appBuildGradle)) {
  let content = fs.readFileSync(appBuildGradle, 'utf8');
  const fixImportHook = `
tasks.matching { it.name.contains("compile") && it.name.contains("JavaWithJavac") }.configureEach {
    doFirst {
        fileTree(layout.buildDirectory.dir("generated/autolinking")).matching { include "**/*.java" }.each { f ->
            if (f.text.contains("expo.core.ExpoModulesPackage")) {
                f.text = f.text.replace("expo.core.ExpoModulesPackage", "expo.modules.ExpoModulesPackage")
                println "✅ 修复 PackageList 导入包名 -> expo.modules.ExpoModulesPackage"
            }
        }
    }
}
`;
  if (!content.includes('fixImportHook_applied')) {
    content += `\n// fixImportHook_applied\n${fixImportHook}\n`;
    fs.writeFileSync(appBuildGradle, content, 'utf8');
    console.log(`✅ Patched app ${appBuildGradle}`);
  }
}

// 3. 修补 AndroidManifest.xml 允许局域网 ws:// 明文连接（Android 9+ Release 默认禁用）
const manifestPath = path.resolve('apps', 'mobile', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (!xml.includes('android:usesCleartextTraffic')) {
    xml = xml.replace('<application', '<application android:usesCleartextTraffic="true"');
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log(`✅ Patched manifest ${manifestPath} (usesCleartextTraffic=true)`);
  } else {
    xml = xml.replace(/android:usesCleartextTraffic="false"/g, 'android:usesCleartextTraffic="true"');
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log(`✅ Verified manifest ${manifestPath} (usesCleartextTraffic=true)`);
  }
}
