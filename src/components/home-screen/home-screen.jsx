import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';

import {requestNewProject} from '../../reducers/project-state';
import {setProjectTitle} from '../../reducers/project-title';
import {
    captureStageThumbnail,
    getRecentProject,
    listRecentProjects,
    rememberRecentProject
} from '../../lib/recent-projects';

import styles from './home-screen.css';

// Start screen like the Scratch Android app: XPenguin at the top and
// previews of the projects made on this device below it. It is shown on
// launch in the Android, desktop and web apps, and can be reopened from
// the Home button in the editor menu bar.
class HomeScreen extends React.Component {
    constructor (props) {
        super(props);
        this.state = {open: true, recentProjects: [], performanceOn: false};
        bindAll(this, [
            'handleClose',
            'open',
            'refresh',
            'handleNewProject',
            'handleOpenFile',
            'handleTogglePerformance'
        ]);
    }
    componentDidMount () {
        window.addEventListener('xpenguin-open-home', this.open);
        this.refresh();
    }
    componentWillUnmount () {
        window.removeEventListener('xpenguin-open-home', this.open);
    }
    refresh () {
        listRecentProjects().then(recentProjects => this.setState({recentProjects}));
    }
    open () {
        this.setState({open: true});
        this.refresh();
    }
    handleClose () {
        this.setState({open: false});
    }
    handleNewProject () {
        this.props.onRequestNewProject();
        this.handleClose();
    }
    handleOpenFile () {
        this.handleClose();
        this.props.onStartSelectingFileUpload();
    }
    handleOpenRecentProject (project) {
        return () => {
            getRecentProject(project.id)
                .then(recent => {
                    if (!recent || !recent.blob) throw new Error('Recent project not found');
                    return recent.blob.arrayBuffer()
                        .then(buffer => this.props.vm.loadProject(buffer))
                        .then(() => {
                            this.props.onSetProjectTitle(recent.title);
                            const thumbnail = captureStageThumbnail(this.props.vm) || recent.thumbnail;
                            return rememberRecentProject(recent.title, recent.blob, thumbnail);
                        });
                })
                .then(() => this.handleClose())
                .catch(error => {
                    // eslint-disable-next-line no-alert
                    alert(`Could not open the project: ${(error && error.message) || error}`);
                });
        };
    }
    handleTogglePerformance () {
        // Compiler/Turbo performance mode: Turbo Mode plus 60 FPS.
        // Honest limit: the TurboWarp compiler itself lives in the
        // TurboWarp VM, which XPenguin does not use yet, so this toggle
        // does not compile blocks to JavaScript.
        const vm = this.props.vm;
        const enable = !this.state.performanceOn;
        vm.setTurboMode(enable);
        vm.setCompatibilityMode(!enable);
        vm.runtime.quit();
        vm.runtime.start();
        this.setState({performanceOn: enable});
    }
    render () {
        if (!this.state.open) return null;
        const {recentProjects, performanceOn} = this.state;
        return (
            <div className={styles.overlay}>
                <div className={styles.header}>
                    <div className={styles.logo}>{'X'}</div>
                    <div>
                        <div className={styles.title}>{'XPenguin'}</div>
                        <div className={styles.subtitle}>{'Your projects on this device'}</div>
                    </div>
                    <button
                        className={styles.close}
                        onClick={this.handleClose}
                    >{'Continue editing'}</button>
                </div>
                <div className={styles.content}>
                    <div className={styles.actions}>
                        <button
                            className={styles.primary}
                            onClick={this.handleNewProject}
                        >{'+ New project'}</button>
                        <button
                            className={styles.secondary}
                            onClick={this.handleOpenFile}
                        >{'Open project (.sb3)'}</button>
                    </div>
                    <div className={styles.sectionTitle}>{'Recent projects'}</div>
                    {recentProjects.length === 0 ? (
                        <div className={styles.empty}>
                            {'No projects yet. Create a new project, save it, and its preview will appear here.'}
                        </div>
                    ) : (
                        <div className={styles.grid}>
                            {recentProjects.map(project => (
                                <button
                                    className={styles.card}
                                    key={project.id}
                                    onClick={this.handleOpenRecentProject(project)}
                                >
                                    {project.thumbnail ? (
                                        <img
                                            alt=""
                                            className={styles.thumb}
                                            src={project.thumbnail}
                                        />
                                    ) : (
                                        <div className={styles.placeholder}>{'X'}</div>
                                    )}
                                    <div className={styles.cardBody}>
                                        <div className={styles.cardTitle}>{project.title}</div>
                                        <div className={styles.date}>
                                            {new Date(project.updatedAt).toLocaleString()}
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                    <div className={styles.performance}>
                        <div className={styles.performanceText}>
                            <div className={styles.performanceTitle}>
                                {`Compiler / Turbo: ${performanceOn ? 'On' : 'Off'}` +
                                ` · 60 FPS: ${performanceOn ? 'On' : 'Off'}`}
                            </div>
                            <div className={styles.performanceNote}>
                                {'Performance mode turns on Turbo Mode and 60 FPS. ' +
                                'The TurboWarp compiler VM is not included yet, ' +
                                'so blocks still run in the XPenguin interpreter.'}
                            </div>
                        </div>
                        <button
                            className={styles.toggle}
                            onClick={this.handleTogglePerformance}
                        >{performanceOn ? 'Turn off' : 'Turn on'}</button>
                    </div>
                </div>
            </div>
        );
    }
}

HomeScreen.propTypes = {
    onRequestNewProject: PropTypes.func.isRequired,
    onSetProjectTitle: PropTypes.func.isRequired,
    onStartSelectingFileUpload: PropTypes.func.isRequired,
    vm: PropTypes.shape({
        loadProject: PropTypes.func,
        renderer: PropTypes.object,
        runtime: PropTypes.object,
        setCompatibilityMode: PropTypes.func,
        setTurboMode: PropTypes.func
    }).isRequired
};

const mapStateToProps = state => ({vm: state.scratchGui.vm});
const mapDispatchToProps = dispatch => ({
    onRequestNewProject: () => dispatch(requestNewProject(false)),
    onSetProjectTitle: title => dispatch(setProjectTitle(title))
});

export default connect(mapStateToProps, mapDispatchToProps)(HomeScreen);
