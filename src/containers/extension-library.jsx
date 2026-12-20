import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import VM from 'scratch-vm';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import extensionLibraryContent from '../lib/libraries/extensions/index.jsx';

import LibraryComponent from '../components/library/library.jsx';
import Prompt from './prompt.jsx';
import extensionIcon from '../components/action-menu/icon--sprite.svg';
import {loadCustomExtensionFile, loadCustomExtensionURL} from '../lib/load-custom-extension.js';

const messages = defineMessages({
    extensionTitle: {
        defaultMessage: 'Choose an Extension',
        description: 'Heading for the extension library',
        id: 'gui.extensionLibrary.chooseAnExtension'
    },
    extensionUrl: {
        defaultMessage: 'Enter the URL of the extension',
        description: 'Prompt for unoffical extension url',
        id: 'gui.extensionLibrary.extensionUrl'
    },
    extensionUrlTitle: {
        defaultMessage: 'Load extension from URL',
        description: 'Title of the modal asking for an extension URL',
        id: 'gui.extensionLibrary.extensionUrlTitle'
    }
});

class ExtensionLibrary extends React.PureComponent {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleItemSelect',
            'handleExtensionFileSelect',
            'handleUrlPromptOk',
            'handleUrlPromptCancel',
            'handleLibraryClose'
        ]);
        this.state = {urlPromptOpen: false};
        // Library item waiting for the URL modal, set in handleItemSelect.
        this.urlPromptItem = null;
        this.closeTimer = null;
    }
    componentWillUnmount () {
        if (this.closeTimer) clearTimeout(this.closeTimer);
    }
    // LibraryComponent closes itself before reporting the selected item
    // (handleSelect: handleClose, then onItemSelected), and closing
    // unmounts this component. That was fine with the synchronous
    // window.prompt(), but a modal rendered here would be unmounted
    // before it ever showed. So hold the close for one tick: if the
    // selection opens the URL modal, stay mounted until it is answered;
    // otherwise close as before.
    handleLibraryClose () {
        if (this.closeTimer) return;
        this.closeTimer = setTimeout(() => {
            this.closeTimer = null;
            if (!this.urlPromptItem) this.props.onRequestClose();
        }, 0);
    }
    loadExtensionFromUrl (url) {
        loadCustomExtensionURL(url, this.props.vm)
            .then(extensionId => this.props.onCategorySelected(extensionId))
            .then(() => this.props.onRequestClose())
            .catch(error => {
                // eslint-disable-next-line no-alert
                alert(`Could not load extension: ${(error && error.message) || error || 'Unknown error'}`);
            });
    }
    handleUrlPromptOk (input) {
        const item = this.urlPromptItem;
        this.urlPromptItem = null;
        this.setState({urlPromptOpen: false});
        // The library close held back in handleLibraryClose happens now,
        // like it did right after the old prompt was answered.
        this.props.onRequestClose();
        const url = (input || '').trim();
        if (!url || !item) return;
        if (item.extensionLoader) {
            this.loadExtensionFromUrl(url);
        }
        // Items without an extensionId never loaded anything after the old
        // prompt either (the load below requires an id), so there is
        // nothing more to do for them.
    }
    handleUrlPromptCancel () {
        this.urlPromptItem = null;
        this.setState({urlPromptOpen: false});
        this.props.onRequestClose();
    }
    handleItemSelect (item) {
        if (item.extensionFileLoader) {
            this.handleExtensionFileSelect();
            return;
        }
        if (item.extensionLoader) {
            // Ask for the URL in our own modal: window.prompt() is not
            // supported in Electron, so it threw there and loading an
            // extension from a URL silently did nothing on desktop.
            this.urlPromptItem = item;
            this.setState({urlPromptOpen: true});
            return;
        }

        if (item.customExtension) {
            loadCustomExtensionURL(item.extensionURL, this.props.vm)
                .then(extensionId => this.props.onCategorySelected(extensionId))
                .then(() => this.props.onRequestClose())
                .catch(error => {
                    // eslint-disable-next-line no-alert
                    alert(`Could not load extension: ${(error && error.message) || error || 'Unknown error'}`);
                });
            return;
        }

        const id = item.extensionId;
        const url = item.extensionURL ? item.extensionURL : id;
        if (!item.disabled && !id) {
            // Same modal as above instead of window.prompt(), which
            // Electron does not support.
            this.urlPromptItem = item;
            this.setState({urlPromptOpen: true});
            return;
        }
        if (id && !item.disabled) {
            if (this.props.vm.extensionManager.isExtensionLoaded(id)) {
                this.props.onCategorySelected(id);
                this.props.onRequestClose();
            } else {
                this.props.vm.extensionManager.loadExtensionURL(url).then(() => {
                    this.props.onCategorySelected(id);
                    this.props.onRequestClose();
                })
                    .catch(error => {
                    // eslint-disable-next-line no-alert
                        alert(`Could not load extension: ${(error && error.message) || error || 'Unknown error'}`);
                    });
            }
        }
    }
    handleExtensionFileSelect () {
        const vm = this.props.vm;
        const onCategorySelected = this.props.onCategorySelected;
        const onRequestClose = this.props.onRequestClose;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.js,.mjs,application/javascript,text/javascript';
        input.style.display = 'none';
        input.onchange = () => {
            const file = input.files && input.files[0];
            input.remove();
            if (!file) return;

            loadCustomExtensionFile(file, vm).then(extensionId => {
                onCategorySelected(extensionId);
                onRequestClose();
            })
                .catch(error => {
                // eslint-disable-next-line no-alert
                    alert(`Could not load extension file: ${(error && error.message) || error || 'Unknown error'}`);
                });
        };
        document.body.appendChild(input);
        input.click();
    }
    render () {
        const extensionLibraryThumbnailData = extensionLibraryContent.map(extension => ({
            rawURL: extension.iconURL || extensionIcon,
            ...extension
        }));
        return (
            <React.Fragment>
                <LibraryComponent
                    data={extensionLibraryThumbnailData}
                    filterable
                    id="extensionLibrary"
                    title={this.props.intl.formatMessage(messages.extensionTitle)}
                    visible={this.props.visible}
                    onItemSelected={this.handleItemSelect}
                    onRequestClose={this.handleLibraryClose}
                />
                {this.state.urlPromptOpen ? (
                    <Prompt
                        isStage
                        label={`${this.props.intl.formatMessage(messages.extensionUrl)}:`}
                        showCloudOption={false}
                        showListMessage={false}
                        showVariableOptions={false}
                        title={this.props.intl.formatMessage(messages.extensionUrlTitle)}
                        vm={this.props.vm}
                        onCancel={this.handleUrlPromptCancel}
                        onOk={this.handleUrlPromptOk}
                    />
                ) : null}
            </React.Fragment>
        );
    }
}

ExtensionLibrary.propTypes = {
    intl: intlShape.isRequired,
    onCategorySelected: PropTypes.func,
    onRequestClose: PropTypes.func,
    visible: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired // eslint-disable-line react/no-unused-prop-types
};

export default injectIntl(ExtensionLibrary);
