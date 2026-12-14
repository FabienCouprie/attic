# Agrandit l'écran du runner avant la passe de bout en bout (décision N11-A).
#
# POURQUOI : l'écran d'un runner Windows de GitHub fait 1024 × 768. La fenêtre d'Electron, demandée en
# 1400 × 900 par `electron/main.cjs`, y tombe à 1008 × 681, et l'inspecteur couvre alors le nœud que
# deux specs déplacent à la souris (`ouverture-sans-reecriture`, `persistance-aller-retour`).
#
# PAR `ChangeDisplaySettings` DE user32, que toute session Windows a : `Set-DisplayResolution` n'existe
# que sur certaines éditions serveur. Le mode demandé n'est posé que si la carte le propose ; sinon le
# plus grand qu'elle propose l'est, et la liste des modes est écrite pour qu'on sache pourquoi.
#
# L'ÉCRAN OBTENU EST RELU, et le dit dans le résumé du run. Un écran resté trop petit fait échouer le
# script : le workflow garde l'étape non bloquante, pour que la passe tourne quand même, mais l'étape
# s'affiche en échec et les deux specs rougiront pour une raison écrite.
#
# Essai sans rien changer : `powershell -File scripts/ecran-du-runner.ps1 -Essai`.
param(
  [int]$Largeur = 1920,
  [int]$Hauteur = 1080,
  [switch]$Essai
)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class EcranDuRunner {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public short dmSpecVersion;
    public short dmDriverVersion;
    public short dmSize;
    public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX;
    public int dmPositionY;
    public int dmDisplayOrientation;
    public int dmDisplayFixedOutput;
    public short dmColor;
    public short dmDuplex;
    public short dmYResolution;
    public short dmTTOption;
    public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel;
    public int dmPelsWidth;
    public int dmPelsHeight;
    public int dmDisplayFlags;
    public int dmDisplayFrequency;
    public int dmICMMethod;
    public int dmICMIntent;
    public int dmMediaType;
    public int dmDitherType;
    public int dmReserved1;
    public int dmReserved2;
    public int dmPanningWidth;
    public int dmPanningHeight;
  }
  [DllImport("user32.dll", CharSet = CharSet.Ansi)]
  public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);
  [DllImport("user32.dll", CharSet = CharSet.Ansi)]
  public static extern int ChangeDisplaySettings(ref DEVMODE devMode, int flags);

  public static DEVMODE Mode(int numero, out bool trouve) {
    DEVMODE m = new DEVMODE();
    m.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    trouve = EnumDisplaySettings(null, numero, ref m);
    return m;
  }
}
'@

$MODE_COURANT = -1
$DM_PELSWIDTH = 0x80000
$DM_PELSHEIGHT = 0x100000
$CDS_TEST = 0x2

# PAR `SystemInformation`, ET NON PAR `Screen` : `Screen` garde la liste des écrans en cache jusqu'à
# ce qu'une boucle de messages voie le changement, et un script n'en a pas. `SystemInformation`
# relit le système à chaque appel.
function Get-Ecran {
  $taille = [System.Windows.Forms.SystemInformation]::PrimaryMonitorSize
  $utile = [System.Windows.Forms.SystemInformation]::WorkingArea
  [pscustomobject]@{
    Largeur = $taille.Width; Hauteur = $taille.Height
    Utile = "$($utile.Width) × $($utile.Height)"
  }
}

function Write-Resume([string]$ligne) {
  Write-Output $ligne
  if ($env:GITHUB_STEP_SUMMARY) { Add-Content -Path $env:GITHUB_STEP_SUMMARY -Value $ligne -Encoding utf8 }
}

# Les modes que la carte propose, sans doublons de fréquence ou de profondeur.
$modes = @{}
for ($i = 0; ; $i++) {
  $trouve = $false
  $m = [EcranDuRunner]::Mode($i, [ref]$trouve)
  if (-not $trouve) { break }
  $modes["$($m.dmPelsWidth)x$($m.dmPelsHeight)"] = $m
}
if ($modes.Count -eq 0) { throw "La carte d'affichage ne donne aucun mode : l'écran ne peut pas être changé." }

$avant = Get-Ecran
$voulu = "${Largeur}x${Hauteur}"
$cible = if ($modes.ContainsKey($voulu)) { $modes[$voulu] } else {
  $modes.Values | Sort-Object { [long]$_.dmPelsWidth * $_.dmPelsHeight } -Descending | Select-Object -First 1
}
$choisi = "$($cible.dmPelsWidth) × $($cible.dmPelsHeight)"
Write-Output "Écran avant : $($avant.Largeur) × $($avant.Hauteur) (utile $($avant.Utile))"
Write-Output "Mode choisi : $choisi, parmi $($modes.Count) : $(($modes.Keys | Sort-Object) -join ', ')"

$trouve = $false
$courant = [EcranDuRunner]::Mode($MODE_COURANT, [ref]$trouve)
if (-not $trouve) { throw "Le mode courant de l'écran est illisible." }
$courant.dmPelsWidth = $cible.dmPelsWidth
$courant.dmPelsHeight = $cible.dmPelsHeight
$courant.dmFields = $DM_PELSWIDTH -bor $DM_PELSHEIGHT

if ($Essai) {
  # CDS_TEST demande au pilote si le mode serait accepté, sans le poser : 0 veut dire oui.
  $code = [EcranDuRunner]::ChangeDisplaySettings([ref]$courant, $CDS_TEST)
  Write-Output "Essai : rien n'est changé. Le pilote répond $code à la demande de $($courant.dmPelsWidth) × $($courant.dmPelsHeight)."
  exit 0
}
$code = [EcranDuRunner]::ChangeDisplaySettings([ref]$courant, 0)

$apres = Get-Ecran
Write-Resume "Écran du runner : $($apres.Largeur) × $($apres.Hauteur) (utile $($apres.Utile)), demandé ${Largeur} × ${Hauteur}, code $code."
if ($apres.Largeur -lt $Largeur -or $apres.Hauteur -lt $Hauteur) {
  Write-Resume ("**L'écran est resté plus petit que demandé** : ``ouverture-sans-reecriture`` et " +
    "``persistance-aller-retour`` rougiront, l'inspecteur couvrant le nœud qu'elles déplacent (N11).")
  exit 1
}
