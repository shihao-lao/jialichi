param(
    [Parameter(Mandatory = $true, ParameterSetName = 'Deploy')]
    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9.-]*$')]
    [string]$Server,
    [Parameter(ParameterSetName = 'Deploy')]
    [switch]$CheckOnly,
    [Parameter(ParameterSetName = 'Deploy')]
    [switch]$Offline,
    [Parameter(Mandatory = $true, ParameterSetName = 'Prepare')]
    [switch]$PrepareOffline
)
$ErrorActionPreference = 'Stop'
$archive = $null
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $files = @('package.json', 'package-lock.json', 'tsconfig.json', 'Dockerfile',
        '.dockerignore', 'compose.private.yaml', 'deploy/init.sql', 'deploy/private.sh')
    $files += Get-ChildItem server/src -File -Filter '*.ts' | ForEach-Object { "server/src/$($_.Name)" }
    $files += Get-ChildItem server/migrations -File -Filter '*.sql' | ForEach-Object { "server/migrations/$($_.Name)" }
    if ($PrepareOffline) {
        [void](New-Item -ItemType Directory -Force -Path work)
        docker build --platform linux/amd64 -t jialichi-api:private-offline .
        if ($LASTEXITCODE) { throw 'Local API build failed.' }
        if (!(docker image ls --quiet postgres:16-alpine)) {
            docker pull --platform linux/amd64 postgres:16-alpine
            if ($LASTEXITCODE) { throw 'PostgreSQL image download failed.' }
        }
        docker image tag postgres:16-alpine jialichi-db:private-offline
        if ($LASTEXITCODE) { throw 'Database image tag failed.' }
        docker image save -o work/private-images.tar jialichi-api:private-offline jialichi-db:private-offline
        if ($LASTEXITCODE) { throw 'Image export failed.' }
    }
    if ($PrepareOffline) {
        $files += 'work/private-images.tar'
    }
    foreach ($file in $files) {
        if ((Get-Item -Force -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Unexpected link: $file"
        }
    }
    if ($Offline) { $files += 'work/private-images.tar' }
    if ($Offline -or $PrepareOffline) {
        $archive = Join-Path $PWD 'work/private-offline.tgz'
    } else {
        $archive = [IO.Path]::GetTempFileName()
    }
    if (!$Offline) {
        tar.exe -czf $archive -- @files
        if ($LASTEXITCODE -ne 0) { throw 'Packaging failed.' }
    }
    $entries = tar.exe -tzf $archive
    if ($LASTEXITCODE -ne 0 -or (Compare-Object $files $entries)) { throw 'Unexpected archive contents.' }
    $digest = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
    Write-Host "Private API package: $($entries.Count) files, SHA256 $digest"
    if ($PrepareOffline) {
        Set-Content -LiteralPath "$archive.sha256" -Value $digest -Encoding ASCII
        Write-Host "Offline package ready: $archive"
        return
    }
    if ($Offline -and (Get-Content -LiteralPath "$archive.sha256") -ne $digest) {
        throw 'Offline package damaged. Run -PrepareOffline again.'
    }
    if ($CheckOnly) { $entries; return }

    # A single SSH connection. Only OpenSSH handles the password prompt.
    $remote = 'set -eu; umask 077; cd /opt; stage=$(mktemp -d /opt/jlc-upload.XXXXXXXX); ' +
        'trap ''rm -rf -- $stage'' EXIT; cd $stage; ' +
        'cat > app.tgz; echo ''' + $digest + '  app.tgz'' | sha256sum -c -; ' +
        'tar -xzf app.tgz; bash deploy/private.sh'
    Write-Host "Connecting to root@$Server for private deployment. Enter the server password if prompted."
    # Use a binary stream even in Windows PowerShell 5.1.
    $ssh = New-Object System.Diagnostics.Process
    $ssh.StartInfo.FileName = (Get-Command ssh.exe -CommandType Application | Select-Object -First 1).Source
    $ssh.StartInfo.Arguments = "-T -o StrictHostKeyChecking=yes -o ConnectTimeout=15 root@$Server `"$remote`""
    $ssh.StartInfo.UseShellExecute = $false
    $ssh.StartInfo.RedirectStandardInput = $true
    $inputFile = [IO.File]::OpenRead($archive)
    $started = $false
    try {
        $started = $ssh.Start()
        $buffer = New-Object byte[] 1048576
        while (($n = $inputFile.Read($buffer,0,$buffer.Length)) -gt 0) {
            $ssh.StandardInput.BaseStream.Write($buffer,0,$n)
            Write-Progress -Activity 'Uploading private API' -PercentComplete (100*$inputFile.Position/$inputFile.Length)
        }
    } finally {
        $inputFile.Dispose()
        Write-Progress -Activity 'Uploading private API' -Completed
        if ($started) {
            $ssh.StandardInput.BaseStream.Close()
            $ssh.WaitForExit()
        }
    }
    if ($ssh.ExitCode -ne 0) { throw "Deployment failed (SSH exit $($ssh.ExitCode))." }
} finally {
    if ($archive -and !$Offline -and !$PrepareOffline) { Remove-Item -LiteralPath $archive -Force }
    Pop-Location
}
