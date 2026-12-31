"""Client-side frame. Delegate move, resize, snapping and the Plasma menu to the desktop."""

from pathlib import Path
from PySide6.QtWidgets import (QApplication,QWidget,QHBoxLayout,QVBoxLayout,QToolButton,
                               QStyle,QMenu,QLabel)
from PySide6.QtCore import Qt,QEvent,QTimer,QSettings

class Frame(QWidget):
    def __init__(self,content,prefs):
        super().__init__()
        self.content=content
        self.setting=prefs/'custom-frame'
        self.native=not self.setting.exists()
        self.setWindowTitle('Luvra')
        if not self.native:self.setWindowFlag(Qt.FramelessWindowHint)
        self.box=QVBoxLayout(self)
        self.box.setSpacing(0)
        self.setStyleSheet('Frame {background:#171b27} QToolButton {border:0;background:transparent;color:white} QToolButton:hover {background:#394357} QToolButton#close:hover {background:#b43952}')
        self.bar=QWidget()
        self.bar.setFixedHeight(max(32,self.fontMetrics().height()+12))
        layout=QHBoxLayout(self.bar)
        layout.setContentsMargins(3,0,3,0)
        layout.setSpacing(0)
        self.box.addWidget(self.bar)
        self.box.addWidget(content,1)
        self.buttons={}
        def button(key,title,icon,fn):
            b=QToolButton()
            b.setAccessibleName(title)
            b.setObjectName(title.lower())
            b.setToolTip(title)
            b.setFixedSize(38,self.bar.height())
            b.setIcon(icon)
            b.clicked.connect(fn)
            self.buttons[key]=b
        button('M','Window menu',self.windowIcon(),self.menu)
        for k,title,fn,s in [('I','Minimize',self.showMinimized,'Min'),('A','Maximize',self.toggle,'Max'),('X','Close',self.close,'Close')]:
            button(k,title,self.style().standardIcon(getattr(QStyle,'SP_TitleBar'+s+'Button')),fn)
        conf=QSettings(str(Path.home()/'.config/kwinrc'),QSettings.IniFormat)
        self.double=conf.value('Windows/TitlebarDoubleClickCommand','Maximize')
        for side,default in [('Left','M'),('Right','IAX')]:
            for k in conf.value('org.kde.kdecoration2/ButtonsOn'+side,default):
                if k in self.buttons:layout.addWidget(self.buttons[k])
            if side=='Left':
                title=QLabel('Luvra')
                title.setStyleSheet('color:#eef1fc;font-weight:600')
                title.setAttribute(Qt.WA_TransparentForMouseEvents)
                layout.addWidget(title,1,Qt.AlignCenter)
        self.bar.setCursor(Qt.ArrowCursor)
        self.content.setCursor(Qt.ArrowCursor)
        self.bar.setVisible(not self.native)
        self.setMouseTracking(True)
        self.refresh()

    def menu(self,position=None):
        # KWin's keyboard shortcut anchors the menu at the window origin.
        from PySide6.QtGui import QCursor
        menu=QMenu(self)
        menu.setStyleSheet('QMenu{background:#20232b;color:#f5f6fa;padding:5px;border:1px solid #414753} QMenu::item{padding:6px 25px} QMenu::item:selected{background:#365765}')
        menu.addAction('Restore' if self.isMaximized() else 'Maximize',self.toggle)
        if len(QApplication.screens())>1:
            screens=menu.addMenu('Move to Screen')
            for screen in QApplication.screens():
                screens.addAction(screen.name(),lambda checked=False,s=screen:self.move_screen(s))
        menu.addAction('Minimize',self.showMinimized)
        above=menu.addAction('Keep Above Others')
        above.setCheckable(True)
        above.setChecked(bool(self.windowFlags() & Qt.WindowStaysOnTopHint))
        above.triggered.connect(self.above)
        more=menu.addMenu('More Actions')
        more.addAction('Leave Full Screen' if self.isFullScreen() else 'Full Screen',
                       self.showNormal if self.isFullScreen() else self.showFullScreen)
        menu.addSeparator()
        menu.addAction('Close',self.close)
        menu.exec(position if hasattr(position,'x') else QCursor.pos())
        menu.deleteLater()

    def above(self,on):
        self.setWindowFlag(Qt.WindowStaysOnTopHint,on)
        self.show()

    def move_screen(self,screen):
        self.windowHandle().setScreen(screen)
        self.move(screen.availableGeometry().center()-self.rect().center())

    def leaveEvent(self,event):
        self.unsetCursor()
        super().leaveEvent(event)

    def refresh(self):
        n=0 if self.native or self.isMaximized() or self.isFullScreen() else 5
        self.unsetCursor()
        self.box.setContentsMargins(n,7 if n else 0,n,n)
        b=self.buttons['A']
        b.setIcon(self.style().standardIcon(QStyle.SP_TitleBarNormalButton if self.isMaximized() else QStyle.SP_TitleBarMaxButton))
        b.setToolTip('Restore' if self.isMaximized() else 'Maximize')

    def changeEvent(self,e):
        super().changeEvent(e)
        if e.type()==QEvent.WindowStateChange and hasattr(self,'buttons'):self.refresh()

    def toggle(self):
        self.showNormal() if self.isMaximized() else self.showMaximized()

    def edges(self,p):
        if self.native or self.isMaximized() or self.isFullScreen():return Qt.Edge(0)
        edge=Qt.Edge(0)
        if p.x()<5:edge|=Qt.LeftEdge
        elif p.x()>=self.width()-5:edge|=Qt.RightEdge
        if p.y()<7:edge|=Qt.TopEdge
        elif p.y()>=self.height()-5:edge|=Qt.BottomEdge
        return edge

    def mouseMoveEvent(self,e):
        edge=self.edges(e.position())
        if edge in (Qt.TopEdge,Qt.BottomEdge):cursor=Qt.SizeVerCursor
        elif edge in (Qt.LeftEdge,Qt.RightEdge):cursor=Qt.SizeHorCursor
        elif edge in (Qt.TopEdge|Qt.LeftEdge,Qt.BottomEdge|Qt.RightEdge):cursor=Qt.SizeFDiagCursor
        elif edge:cursor=Qt.SizeBDiagCursor
        else:cursor=Qt.ArrowCursor
        self.setCursor(cursor)

    def mousePressEvent(self,e):
        edge=self.edges(e.position())
        if edge and e.button()==Qt.LeftButton:self.windowHandle().startSystemResize(edge)
        elif self.bar.geometry().contains(e.pos()) and not self.native:
            if e.button()==Qt.RightButton:self.menu(e.globalPosition().toPoint())
            elif e.button()==Qt.LeftButton:self.windowHandle().startSystemMove()

    def mouseDoubleClickEvent(self,e):
        if self.bar.geometry().contains(e.pos()) and e.button()==Qt.LeftButton:
            if self.double=='Minimize':self.showMinimized()
            elif self.double=='Maximize':self.toggle()

    def closeEvent(self,e):
        if not self.content.close():e.ignore()
        else:e.accept()
