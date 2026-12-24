#!/bin/zsh
# 본사 · 점주 · 직원 앱을 아카이브해서 App Store Connect(TestFlight)에 올린다.
# 사용: ios/scripts/upload.sh [Hq|Owner|Staff|all]   (기본 all = Hq · Owner. Staff 는 빌드 번호를 따로 세서 따로 올린다)
# 전제: Xcode → Settings → Accounts 에 project.yml 의 DEVELOPMENT_TEAM 팀 계정이 로그인돼 있고,
#       App Store Connect 에 같은 번들 ID 로 앱이 만들어져 있다. 빌드 번호(CURRENT_PROJECT_VERSION)는 매번 올린다.
set -euo pipefail
cd "$(dirname "$0")/.."
# App Store Connect API 키(ios/asc-api-key.p8, 레포 제외)가 있으면 Xcode 로그인 없이 서명 · 업로드한다
KEY=$PWD/asc-api-key.p8
AUTH=()
[[ -f $KEY ]] && AUTH=(-authenticationKeyPath $KEY -authenticationKeyID ${ASC_KEY_ID:-N6QBRNT77C} \
  -authenticationKeyIssuerID ${ASC_ISSUER_ID:-f6c1247b-7ad5-478e-9e61-aaa60888945c})
TEAM=$(awk '/DEVELOPMENT_TEAM:/ {print $2; exit}' project.yml)
OUT=build/upload
mkdir -p $OUT
cat > $OUT/ExportOptions.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$TEAM</string>
  <key>signingStyle</key><string>automatic</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
command -v xcodegen >/dev/null && xcodegen generate -q
schemes=(Hq Owner); [[ "${1:-all}" != all ]] && schemes=("$1")
for s in $schemes; do
  echo "== $s 아카이브"
  xcodebuild -project AnseongKkakdugi.xcodeproj -scheme $s -configuration Release \
    -destination 'generic/platform=iOS' -archivePath $OUT/$s.xcarchive -allowProvisioningUpdates $AUTH archive -quiet
  echo "== $s 업로드"
  xcodebuild -exportArchive -archivePath $OUT/$s.xcarchive -exportOptionsPlist $OUT/ExportOptions.plist \
    -exportPath $OUT/$s -allowProvisioningUpdates $AUTH
done
echo "완료. App Store Connect → TestFlight 에서 처리(10~30분)를 기다린다."
