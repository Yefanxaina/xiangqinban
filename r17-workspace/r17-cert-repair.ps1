$ErrorActionPreference = 'Stop'
$file = Resolve-Path 'xqban-demo/js/app.js'
$source = [IO.File]::ReadAllText($file)
function Replace-Block($begin, $end, $replacement) {
    $start = $script:source.IndexOf($begin)
    if ($start -lt 0) { throw "Missing block $begin" }
    $stop = $script:source.IndexOf($end, $start + $begin.Length)
    if ($stop -lt 0) { throw "Missing end $end" }
    $script:source = $script:source.Substring(0,$start) + $replacement + $script:source.Substring($stop)
}
Replace-Block '  PAGES.certFace = ' '  function syncOrder(o)' @'
  function pensionChannelPage(step,title,description) {
    return `<div class="page">
      ${stepBar(step)}
      <div class="card pad">
        <h2 class="page-h2">${esc(title)}</h2>
        <p>${esc(description)}</p>
      </div>
      <div class="sec">
        <button class="btn btn-primary btn-block" data-act="go" data-to="certHelp">查看官方认证方式</button>
        <button class="btn btn-ghost btn-block" data-act="go" data-to="catalog" data-category="social">申请村级协助</button>
      </div>
    </div>`;
  }
  PAGES.certFace = () => pensionChannelPage(2,'请在官方渠道核验身份','乡亲办未接入官方人脸核验。请通过电子社保卡完成本人认证。');
  PAGES.certSubmit = () => pensionChannelPage(3,'请通过官方渠道提交','打开电子社保卡或人社服务平台，按官方步骤提交本人认证。');
  PAGES.certResult = () => pensionChannelPage(4,'请查看官方认证结果','此页面没有官方认证回执。认证状态和有效期请以官方渠道的记录为准。');
  let startingCall = false;


'@
Replace-Block '  PAGES.certResult = () => {' '  // ---------------- 通话对象' ''
Replace-Block '  async function certStart() {' '  function readPhotoBase64(file)' ''
Replace-Block "      case 'cert-start':" "      case 'call':" ''
Replace-Block "      case 'speak-result':" "      case 'send-code':" ''
Replace-Block "    } else if (demo === 'certResult') {" "    } else if (demo === 'voiceText') {" @'
    } else if (demo === 'certResult') {
      session = demoSession();
      localStorage.setItem(LS_SESSION, JSON.stringify(session));
      route = { name: 'certResult', params: {} };


'@
$source = $source -replace '(?m)^    faceStarted = false;\r?\n',''
$source = $source -replace '(?m)^  const certFlow = .*?;\r?\n',''
$source = $source.Replace('data-act="cert-start">是本人，开始认证','data-act="go" data-to="certHelp">查看本人认证方式')
$source = $source.Replace('data-act="cert-proxy">本人不在，呼叫代办员上门','data-act="go" data-to="catalog" data-category="social">申请村级认证协助')
$source = $source.Replace('认证由公安人口库核验身份，人脸信息仅用于本次比对，不留存原图。','认证资格和结果请通过官方渠道核对。')
$source = $source.Replace('  PAGES.call = () => {', @'
  PAGES.call = () => {
    if (callState.status==='idle' || (!callState.sessionId && !callState.peer)) return '<div class="page"><h2 class="page-h2">当前没有通话</h2><p>请从服务入口选择联系人。</p></div>';

'@)
$source = $source -replace "      toast\('通话已结束'\);\r?\n      back\(\);\r?\n",''
$source = $source.Replace('if (!r) return ''<div class="page"></div>'';', 'if (!r) return ''<div class="page"><h2 class="page-h2">没有待查看的办理结果</h2><button class="btn btn-primary btn-block" data-act="tab" data-tab="orders">查看办理记录</button></div>'';')
[IO.File]::WriteAllText($file,$source)
