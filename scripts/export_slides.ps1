$out = 'C:\Users\samil\Desktop\ozcift\docs\slides'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$ppt = New-Object -ComObject PowerPoint.Application
$pres = $ppt.Presentations.Open('C:\Users\samil\Desktop\ozcift\docs\SOA-Sunum.pptx', $true, $false, $false)
$pres.Export($out, 'PNG', 1600, 900)
$pres.Close()
$ppt.Quit()
Get-ChildItem $out | Select-Object Name, Length | Format-Table -AutoSize
