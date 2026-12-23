import os
app='无敌计划大王（单机版）.app'
files=[os.path.abspath('build/'+app)]
symlinks={'Applications':'/Applications'}
icon_locations={app:(156,192),'Applications':(484,192)}
icon=os.path.abspath('Icon.icns')
background=os.path.abspath('build/installer.png')
window_rect=((180,160),(640,370))
icon_size=100
text_size=12
format='UDZO'
filesystem='HFS+'
