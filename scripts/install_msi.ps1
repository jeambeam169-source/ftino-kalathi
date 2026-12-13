# Εγκατάσταση καθημερινής ενημέρωσης τιμών Σκλαβενίτη στο MSI.
# Τρέξε το μία φορά στο MSI, σε PowerShell:
#   irm https://raw.githubusercontent.com/jeambeam169-source/ftino-kalathi/main/scripts/install_msi.ps1 | iex
$ErrorActionPreference = 'Stop'
$time = '08:00'   # το MSI ανοίγει μετά τις 8:30, οπότε τρέχει αμέσως μόλις ανοίξει
$dir  = Join-Path $env:USERPROFILE 'kalathi-sk'
$raw  = 'https://raw.githubusercontent.com/jeambeam169-source/ftino-kalathi/main/scripts/sk_daily.py'

# 1. Python
$py = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $py -or $py -like '*WindowsApps*') {
    Write-Host 'Δεν βρέθηκε Python. Εγκατάστησέ το (winget install Python.Python.3.12) και ξανατρέξε αυτό το script.'
    return
}

# 2. Αρχεία
New-Item -ItemType Directory -Force $dir | Out-Null
Invoke-WebRequest $raw -UseBasicParsing -OutFile (Join-Path $dir 'sk_daily.py')

# 3. Token (το πληκτρολογείς εσύ, μένει μόνο στον λογαριασμό σου στα Windows)
if (-not [Environment]::GetEnvironmentVariable('KALATHI_GH_TOKEN', 'User')) {
    $s = Read-Host 'Επικόλλησε το token του GitHub' -AsSecureString
    $t = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
    [Environment]::SetEnvironmentVariable('KALATHI_GH_TOKEN', $t, 'User')
    $env:KALATHI_GH_TOKEN = $t
}

# 4. Δοκιμαστική εκτέλεση
$env:PYTHONIOENCODING = 'utf-8'
& $py (Join-Path $dir 'sk_daily.py')
if ($LASTEXITCODE) { Write-Host 'Η δοκιμή απέτυχε, δεν φτιάχνω προγραμματισμένη εργασία.'; return }

# 5. Προγραμματισμένη εργασία: κάθε μέρα, ή μόλις ανοίξει ο υπολογιστής αν ήταν κλειστός
$cmd = "/c set PYTHONIOENCODING=utf-8 && `"$py`" `"$dir\sk_daily.py`" > `"$dir\last_run.log`" 2>&1"
$action   = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $cmd -WorkingDirectory $dir
$trigger  = New-ScheduledTaskTrigger -Daily -At $time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName 'Kalathi Sklavenitis' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Έτοιμο. Οι τιμές Σκλαβενίτη θα ενημερώνονται κάθε μέρα στις $time. Αρχείο καταγραφής: $dir\last_run.log"
